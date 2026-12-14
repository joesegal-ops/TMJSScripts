// ==UserScript==
// @name         Joblogic - Redeploy Visits (push form versions to engineers)
// @namespace    http://tampermonkey.net/
// @version      1.1.0
// @description  Repointing a job's form rules is INVISIBLE to the engineer until the visit is redeployed — a dispatched visit carries its own snapshot of the forms, and a forced app re-sync does not refresh it (proven 2026-11-23 on PM0000579/001). This finds live visits whose job holds one of the scope forms and calls Scheduler/RedeployVisit on each, so the new form version actually reaches the device. Reads visits first and only looks at form rules for jobs that have something redeployable, so the scan is one cheap GET per job. Dry-run by default, Test-site guard, paced under the Azure WAF, resumable, and every write is logged to a JSONL part file.
// @match        https://go.joblogic.com/Job
// @match        https://go.joblogic.com/Job?*
// @match        https://go.joblogic.com/CompanyForm*
// @match        https://go.joblogic.com/Scheduler*
// @grant        none
// @run-at       document-idle
// @downloadURL  https://raw.githubusercontent.com/joesegal-ops/TMJSScripts/main/JL%20Forms/joblogic-redeploy-visits.user.js
// @updateURL    https://raw.githubusercontent.com/joesegal-ops/TMJSScripts/main/JL%20Forms/joblogic-redeploy-visits.user.js
// ==/UserScript==

(function () {
    'use strict';

    // ===== Shared JL userscript launcher dock (identical in every script) =====
    const JL_DOCK_ID = 'jl-userscript-dock', JL_ORDER_KEY = 'jl-userscript-dock-order', JL_MIN_KEY = 'jl-userscript-dock-min', JL_TOP_KEY = 'jl-userscript-dock-top';
    const JL_BTN_CSS = 'color:#fff;padding:7px 13px;border-radius:4px;border:1px solid transparent;cursor:grab;font-family:"Open Sans",sans-serif;font-size:14px;box-shadow:0 1px 3px rgba(0,0,0,.25);white-space:nowrap;';
    const jlDockList = () => document.getElementById('jl-userscript-dock-list');
    function jlReadOrder() { try { return JSON.parse(localStorage.getItem(JL_ORDER_KEY)) || []; } catch (e) { return []; } }
    function jlSaveOrder() { const l = jlDockList(); if (!l) return; localStorage.setItem(JL_ORDER_KEY, JSON.stringify([...l.children].map(b => b.dataset.scriptId).filter(Boolean))); }
    function jlApplyOrder() { const l = jlDockList(); if (!l) return; [...l.children].sort((a, b) => { const o = jlReadOrder(); let ia = o.indexOf(a.dataset.scriptId), ib = o.indexOf(b.dataset.scriptId); if (ia < 0) ia = 1e9; if (ib < 0) ib = 1e9; return ia - ib; }).forEach(b => l.appendChild(b)); }
    function jlAfter(l, y) { let c = { o: -Infinity, el: null }; for (const el of l.querySelectorAll('button:not(.jl-dragging)')) { const r = el.getBoundingClientRect(); const off = y - (r.top + r.height / 2); if (off < 0 && off > c.o) c = { o: off, el }; } return c.el; }
    function jlSetDockMin(min) { const l = jlDockList(), t = document.getElementById('jl-userscript-dock-toggle'); if (l) l.style.display = min ? 'none' : 'flex'; if (t) t.textContent = (min ? '▸' : '▾') + ' Advanced Controls'; try { localStorage.setItem(JL_MIN_KEY, min ? '1' : '0'); } catch (e) {} }
    function jlGetDock() {
        if (!document.getElementById('jl-dock-style')) { const st = document.createElement('style'); st.id = 'jl-dock-style'; st.textContent = '#jl-userscript-dock button:hover{filter:brightness(1.18);}'; (document.head || document.documentElement).appendChild(st); }
        let d = document.getElementById(JL_DOCK_ID);
        if (!d) { d = document.createElement('div'); d.id = JL_DOCK_ID; document.body.appendChild(d); }
        d.style.cssText = 'position:fixed;top:80px;right:8px;z-index:100000;display:flex;flex-direction:column;gap:8px;align-items:flex-end;';
        const savedTop = localStorage.getItem(JL_TOP_KEY); if (savedTop !== null) d.style.top = savedTop + 'px';
        let t = document.getElementById('jl-userscript-dock-toggle');
        if (!t) {
            t = document.createElement('button');
            t.id = 'jl-userscript-dock-toggle';
            t.title = 'Drag to move up/down • click to expand/collapse';
            t.style.cssText = JL_BTN_CSS + 'background:#072d3d;border-color:#072d3d;touch-action:none;';
            let drag = null;
            t.addEventListener('pointerdown', e => { drag = { y: e.clientY, top: d.getBoundingClientRect().top, moved: false }; try { t.setPointerCapture(e.pointerId); } catch (x) {} t.style.cursor = 'grabbing'; e.preventDefault(); });
            t.addEventListener('pointermove', e => { if (!drag) return; const dy = e.clientY - drag.y; if (Math.abs(dy) > 4) drag.moved = true; if (drag.moved) { const top = Math.max(4, Math.min(window.innerHeight - 40, drag.top + dy)); d.style.top = top + 'px'; } });
            const endDrag = e => { if (!drag) return; const moved = drag.moved; drag = null; t.style.cursor = 'grab'; try { t.releasePointerCapture(e.pointerId); } catch (x) {} if (moved) { try { localStorage.setItem(JL_TOP_KEY, parseInt(d.style.top, 10)); } catch (x) {} } else { jlSetDockMin(jlDockList().style.display !== 'none'); } };
            t.addEventListener('pointerup', endDrag);
            t.addEventListener('pointercancel', endDrag);
            d.appendChild(t);
        }
        let l = document.getElementById('jl-userscript-dock-list');
        if (!l) {
            l = document.createElement('div');
            l.id = 'jl-userscript-dock-list';
            l.style.cssText = 'display:flex;flex-direction:column;gap:8px;align-items:flex-end;';
            l.addEventListener('dragover', e => { e.preventDefault(); const dr = l.querySelector('.jl-dragging'); if (!dr) return; const a = jlAfter(l, e.clientY); if (a == null) l.appendChild(dr); else l.insertBefore(dr, a); });
            l.addEventListener('drop', e => { e.preventDefault(); jlSaveOrder(); });
            d.appendChild(l);
        }
        [...d.children].forEach(c => { if (c.id && c.id.indexOf('jl-launch-') === 0) l.appendChild(c); });
        jlApplyOrder();
        jlSetDockMin(localStorage.getItem(JL_MIN_KEY) !== '0');
        return d;
    }
    function jlDockButton(id, label, color, onClick, desc) {
        jlGetDock();
        const l = jlDockList();
        let b = document.getElementById('jl-launch-' + id);
        if (b) return b;
        const bg = color || '#072d3d';
        b = document.createElement('button');
        b.id = 'jl-launch-' + id;
        b.dataset.scriptId = id;
        b.textContent = label;
        b.title = (desc ? desc + '\n\n' : '') + '(click to open • drag to reorder)';
        b.draggable = true;
        b.style.cssText = JL_BTN_CSS + 'background:' + bg + ';border-color:' + bg + ';';
        b.addEventListener('click', () => { if (b.dataset.justDragged) { delete b.dataset.justDragged; return; } onClick(); });
        b.addEventListener('dragstart', () => { b.classList.add('jl-dragging'); b.style.opacity = '0.4'; });
        b.addEventListener('dragend', () => { b.classList.remove('jl-dragging'); b.style.opacity = '1'; b.dataset.justDragged = '1'; setTimeout(() => { delete b.dataset.justDragged; }, 60); jlSaveOrder(); });
        l.appendChild(b);
        jlApplyOrder();
        return b;
    }
    function jlHelpBanner(text) {
        const b = document.createElement('div');
        b.className = 'jl-help-banner';
        b.style.cssText = 'background:#0e3a4f;color:#e3edf2;font-family:"Open Sans",sans-serif;font-size:11px;line-height:1.45;padding:8px 10px;border-radius:4px;margin:0 0 8px 0;border-left:3px solid #ff7919;';
        b.textContent = text;
        return b;
    }
    function jlRegisterPanel(panelEl, id, label, color, desc) {
        const shown = (panelEl.style.display && panelEl.style.display !== 'none') ? panelEl.style.display : 'block';
        panelEl.style.display = 'none';
        const btn = jlDockButton(id, label, color, () => {
            const opening = panelEl.style.display === 'none';
            panelEl.style.display = opening ? shown : 'none';
            if (opening && desc) {
                const box = getComputedStyle(panelEl).position === 'fixed' ? panelEl : (panelEl.firstElementChild || panelEl);
                if (box && !box.querySelector(':scope > .jl-help-banner')) box.insertBefore(jlHelpBanner(desc), box.firstChild);
            }
            btn.style.boxShadow = opening ? '0 0 0 2px #fff, 0 1px 3px rgba(0,0,0,.25)' : '0 1px 3px rgba(0,0,0,.25)';
        }, desc);
        return btn;
    }
    // ===== end shared dock =====

    const VERSION = '1.0.0';
    const SCRIPT_ID = 'redeploy-visits';
    const SCRIPT_LABEL = '📡 Redeploy Visits';
    const SCRIPT_COLOR = '#1f6f5c';
    const SCRIPT_DESC = 'Pushes the current form versions to engineers by redeploying live visits. A dispatched visit carries its own snapshot of the forms, so repointing the job rules alone never reaches the device. Dry-run by default. Only visits with CanRedeploy are touched; "Not Sent" visits are left alone because they pick the current version up when they are first deployed.';

    // Pacing: see jl-azure-waf-rate-limit. Same floor and backoff as the repoint run.
    const MIN_INTERVAL = 1400;
    const MAX_INTERVAL = 4000;
    const WAF_BACKOFF = [1500, 3000, 6000, 12000, 20000];
    const INDEX_PAGE_SIZE = 2000;
    const FLUSH_EVERY = 200;
    const LOG_MAX_LINES = 400;

    const STORE = 'jl-redeploy-visits-v1';
    const TEST_SITE = 'test site';

    // Statuses Joblogic reports for a visit. CanRedeploy is the flag that matters, but the
    // description is logged so a run can be read back without guessing.
    const SOURCES = [
        { value: 'Open', label: 'Job list: Open tab (the live population)' },
        { value: 'All', label: 'Job list: every job (54k+, very slow)' }
    ];

    function SessionError(msg) { const e = new Error(msg); e.name = 'SessionError'; return e; }

    let running = false;
    let stopRequested = false;

    function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
    async function sleepInterruptible(ms) {
        const step = 250;
        for (let left = ms; left > 0 && !stopRequested; left -= step) await sleep(Math.min(step, left));
    }

    // The DOM token goes stale after ~30 min and a stale one answers HTTP 400 with an EMPTY
    // body, which reads exactly like a logout. Refresh on a timer, not per failure.
    const TOKEN_TTL_MS = 10 * 60 * 1000;
    let _token = '', _tokenAt = 0;

    function domCsrf(doc = document) {
        const el = doc.querySelector('input[name="__RequestVerificationToken"]');
        return el ? el.value : '';
    }

    async function fetchToken() {
        const html = await fetch('/CompanyForm', { credentials: 'same-origin' }).then(r => r.text());
        const m = html.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/);
        if (!m) throw SessionError('No antiforgery token on /CompanyForm — logged out?');
        _token = m[1]; _tokenAt = Date.now();
        return _token;
    }

    async function getCsrf(force) {
        if (!_token) { _token = domCsrf(); _tokenAt = Date.now(); }
        if (force || !_token || Date.now() - _tokenAt > TOKEN_TTL_MS) await fetchToken();
        return _token;
    }

    function downloadText(filename, text, mime) {
        const url = URL.createObjectURL(new Blob([text], { type: mime || 'application/x-ndjson' }));
        const a = document.createElement('a');
        a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
    }

    function loadState() { try { return JSON.parse(localStorage.getItem(STORE)) || null; } catch (e) { return null; } }
    function saveState(s) { try { localStorage.setItem(STORE, JSON.stringify(s)); } catch (e) { log('Could not save resume state: ' + e.message, '#e2a33c'); } }
    function clearState() { try { localStorage.removeItem(STORE); } catch (e) {} }

    // =======================================================================
    // Paced fetch with Azure WAF retry
    // =======================================================================
    let lastRequestAt = 0;
    let currentInterval = MIN_INTERVAL;
    let okStreak = 0;

    async function throttle() {
        const wait = lastRequestAt + currentInterval - Date.now();
        if (wait > 0) await sleep(wait);
        lastRequestAt = Date.now();
    }

    async function isWafBlock(resp) {
        if (![403, 429, 503].includes(resp.status)) return false;
        if (/Azure-Application-Gateway/i.test(resp.headers.get('server') || '')) return true;
        return /text\/html/i.test(resp.headers.get('content-type') || '');
    }

    const isLoginUrl = (u) => /\/Account\/|\/login|identity\./i.test(u || '');

    async function jlFetch(url, opts = {}) {
        for (let attempt = 0; ; attempt++) {
            await throttle();
            let resp;
            try {
                resp = await fetch(url, Object.assign({ credentials: 'same-origin' }, opts));
            } catch (e) {
                if (attempt < WAF_BACKOFF.length && running) { await sleepInterruptible(WAF_BACKOFF[attempt]); continue; }
                throw e;
            }
            if (resp.redirected && isLoginUrl(resp.url)) throw new SessionError('Logged out of Joblogic');
            if (await isWafBlock(resp)) {
                okStreak = 0;
                currentInterval = Math.min(MAX_INTERVAL, currentInterval + 200);
                if (attempt < WAF_BACKOFF.length && running) {
                    setProgressNote('rate-limited — retry in ' + (WAF_BACKOFF[attempt] / 1000) + 's (pace now ' + currentInterval + ' ms)');
                    await sleepInterruptible(WAF_BACKOFF[attempt]);
                    continue;
                }
                throw new Error('Rate-limited by Azure WAF (403) — gave up after retries');
            }
            if (++okStreak >= 60 && currentInterval > MIN_INTERVAL) { currentInterval = Math.max(MIN_INTERVAL, currentInterval - 100); okStreak = 0; }
            return resp;
        }
    }

    // Joblogic throttles a long run by getting SLOWER, not by erroring. Latency is the signal.
    const SLOW_MS = 4000, VERY_SLOW_MS = 9000;
    let slowStreak = 0;
    function noteLatency(ms) {
        if (ms > VERY_SLOW_MS) slowStreak += 2;
        else if (ms > SLOW_MS) slowStreak += 1;
        else slowStreak = Math.max(0, slowStreak - 1);
        if (slowStreak >= 6) {
            currentInterval = Math.min(MAX_INTERVAL, currentInterval + 400);
            setProgressNote('server slowing (' + (ms / 1000).toFixed(1) + 's/call) — pace now ' + currentInterval + ' ms');
            slowStreak = 0;
        }
    }

    const jlError = (res) => (res && res.errors || []).join('; ') || (res && res.Message) || 'unknown error';

    let progressNote = '';
    let renderProgress = () => {};
    function setProgressNote(n) { progressNote = n; renderProgress(); }

    // =======================================================================
    // Endpoints
    //
    // GetVisitsJson is a GET — POST returns 405. RedeployVisit takes a JSON body; form-encoded
    // returns 415. Only visits with CanRedeploy:true can be redeployed; "Not Sent" ones carry
    // CanDeploy instead and are deliberately left alone.
    // =======================================================================
    async function postForm(url, fields, _retried) {
        const fd = new FormData();
        for (const k in fields) fd.append(k, fields[k]);
        const started = Date.now();
        const resp = await jlFetch(url, {
            method: 'POST',
            headers: { 'X-Requested-With': 'XMLHttpRequest', '__RequestVerificationToken': await getCsrf() },
            body: fd
        });
        const body = await resp.text();
        noteLatency(Date.now() - started);
        if ((resp.status === 400 || !body) && !_retried) { await getCsrf(true); return postForm(url, fields, true); }
        if (!/json/i.test(resp.headers.get('content-type') || '')) {
            throw SessionError('Joblogic returned a page instead of JSON — session expired?');
        }
        return JSON.parse(body);
    }

    async function postJson(url, payload, _retried) {
        const started = Date.now();
        const resp = await jlFetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Requested-With': 'XMLHttpRequest',
                '__RequestVerificationToken': await getCsrf()
            },
            body: JSON.stringify(payload)
        });
        const body = await resp.text();
        noteLatency(Date.now() - started);
        if ((resp.status === 400 || !body) && !_retried) { await getCsrf(true); return postJson(url, payload, true); }
        if (!/json/i.test(resp.headers.get('content-type') || '')) {
            throw SessionError('Joblogic returned a page instead of JSON — session expired?');
        }
        return JSON.parse(body);
    }

    async function getJson(url) {
        const started = Date.now();
        const resp = await jlFetch(url, {
            headers: { 'X-Requested-With': 'XMLHttpRequest', '__RequestVerificationToken': await getCsrf() }
        });
        const body = await resp.text();
        noteLatency(Date.now() - started);
        if (!/json/i.test(resp.headers.get('content-type') || '')) {
            throw SessionError('Joblogic returned a page instead of JSON — session expired?');
        }
        return JSON.parse(body);
    }

    /** Every visit on a job, with the flags that decide what can be sent. */
    async function visitsFor(jobId) {
        const j = await getJson('/api/Visit/GetVisitsJson?jobId=' + encodeURIComponent(jobId));
        const ad = j.AdditionalData || j || {};
        return ad.Visits || [];
    }

    async function jobForms(jobId) {
        const res = await postForm('/CompanyForm/JobFormsSearch', { jobId: String(jobId) });
        if (res && res.success === false) throw new Error('JobFormsSearch failed: ' + jlError(res));
        return ((res.AdditionalData || {}).Forms) || [];
    }

    async function redeployVisit(visitId) {
        const res = await postJson('/Scheduler/RedeployVisit', { VisitId: visitId });
        return (res && res.success === true) ? { ok: true } : { ok: false, message: jlError(res) };
    }

    // =======================================================================
    // Scope
    //
    // A form family is the name with any trailing version suffix stripped, the same rule the
    // repoint used — job rules carry per-version names like "… - V5" while the scope list is
    // written in family terms. Normalise BOTH sides or nothing matches.
    // =======================================================================
    function familyOf(name) {
        return String(name || '').replace(/\s*[-–—]?\s*[vV]\d+\s*$/, '').trim().toLowerCase();
    }

    function parseScope(text) {
        return new Set(String(text || '').split('\n').map(familyOf).filter(Boolean));
    }

    /**
     * Joblogic hands dates back as DD/MM/YYYY HH:mm. Parsed by field, never by Date.parse, which
     * reads 03/11/2026 as 11 March in a US locale and would silently shift the whole cutoff.
     * Returns null for anything unparseable, and an unparseable date is never filtered out —
     * a visit is only excluded when its date is known and genuinely too old.
     */
    function visitDate(s) {
        const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(String(s || ''));
        if (!m) return null;
        const d = new Date(+m[3], +m[2] - 1, +m[1]);
        return isNaN(d.getTime()) ? null : d;
    }

    /** Midnight on the 1st of the month containing `now` — the default floor. */
    function startOfMonth(now) {
        const d = now ? new Date(now) : new Date();
        return new Date(d.getFullYear(), d.getMonth(), 1);
    }

    /**
     * What to do with one job, given its visits and (if needed) its form rules.
     * Pure, so it can be unit-tested without a session.
     *
     * `onOrAfter` drops live visits dated before it. A visit still sitting "Read" from months ago
     * is work nobody is doing; re-sending it puts noise on an engineer's device for no benefit,
     * and the first pass on 2026-11-25 did exactly that because it had no date floor at all.
     */
    function planFor(visits, formNames, scopeSet, onOrAfter) {
        let redeployable = (visits || []).filter(v => v.CanRedeploy);
        let tooOld = 0;
        if (onOrAfter) {
            const keep = redeployable.filter(v => {
                const d = visitDate(v.StartDate);
                return d === null || d >= onOrAfter;
            });
            tooOld = redeployable.length - keep.length;
            redeployable = keep;
        }
        if (!redeployable.length) {
            const notSent = (visits || []).filter(v => v.CanDeploy).length;
            const reason = tooOld ? 'too-old' : (notSent ? 'not-sent' : 'no-live-visit');
            return { action: 'skip', reason, notSent, tooOld, visits: (visits || []).length };
        }
        // Only ask about forms once we know there is something to send.
        if (scopeSet && scopeSet.size) {
            const hit = (formNames || []).some(n => scopeSet.has(familyOf(n)));
            if (!hit) return { action: 'skip', reason: 'no-scope-form', visits: (visits || []).length };
        }
        return {
            action: 'redeploy',
            tooOld,
            visits: redeployable.map(v => ({ id: v.Id, status: v.StatusDescription, start: v.StartDate, engineer: v.EngineerName }))
        };
    }

    // =======================================================================
    // Job index
    // =======================================================================
    async function buildJobIndex(tab) {
        const out = [];
        let page = 1, total = Infinity;
        while (out.length < total) {
            if (stopRequested) throw new Error('Stopped');
            setProgress('Indexing jobs… ' + out.length + (isFinite(total) ? '/' + total : ''));
            const resp = await jlFetch('/api/Job/SearchJsonData', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                    '__RequestVerificationToken': await getCsrf()
                },
                body: JSON.stringify({
                    SearchTerm: '', SelectedTab: tab,
                    PageSize: INDEX_PAGE_SIZE, PageIndex: page,
                    EngineerType: 0,
                    IncludePPMJobs: true, IncludeReactiveJobs: true,
                    StatusIds: '',
                    StartLoggedDate: '', EndLoggedDate: '',
                    StartDate: '', EndDate: '',
                    StartCompleteDate: '', EndCompleteDate: '',
                    StartNextContactDate: '', EndNextContactDate: ''
                })
            });
            if (!/json/i.test(resp.headers.get('content-type') || '')) {
                throw SessionError('Job search returned a page instead of JSON — session expired?');
            }
            const data = await resp.json();
            if (data.success === false) throw new Error('Job search failed: ' + (data.errors || []).join('; '));
            const ad = data.AdditionalData || {};
            const jobs = ad.Jobs || [];
            total = ad.TotalCount || 0;
            for (const j of jobs) {
                if (!j.Id) continue;
                out.push({ id: j.Id, number: j.JobNumber || '', status: j.StatusDescription || '', site: j.SiteName || '' });
            }
            if (!jobs.length) break;
            page++;
        }
        return out;
    }

    // =======================================================================
    // UI
    // =======================================================================
    let panel, progressText, logArea, tabSelect, scopeBox, jobsBox, dryChk, testChk, allFormsChk, fromBox;
    let startBtn, stopBtn, resetBtn;

    function mkBtn(label, color, onClick) {
        const b = document.createElement('button');
        b.textContent = label;
        b.style.cssText = 'background:' + color + ';color:#fff;border:none;border-radius:4px;padding:6px 12px;cursor:pointer;font-family:monospace;font-size:12px;';
        b.addEventListener('click', onClick);
        return b;
    }

    function mkArea(ph, rows) {
        const t = document.createElement('textarea');
        t.rows = rows; t.placeholder = ph;
        t.style.cssText = 'width:100%;background:#0a0a1a;color:#eee;border:1px solid #444;border-radius:4px;padding:6px;font-family:monospace;font-size:11px;resize:vertical;';
        return t;
    }

    function mkCheck(labelText, checked, title) {
        const w = document.createElement('label');
        w.style.cssText = 'display:flex;gap:6px;align-items:center;font-family:monospace;font-size:11px;color:#ccc;cursor:pointer;';
        const c = document.createElement('input');
        c.type = 'checkbox'; c.checked = !!checked;
        w.appendChild(c);
        w.appendChild(document.createTextNode(labelText));
        if (title) w.title = title;
        w.input = c;
        return w;
    }

    function createUI() {
        panel = document.createElement('div');
        panel.style.cssText = 'position:fixed;top:70px;right:10px;width:460px;max-height:86vh;overflow:auto;background:#12122a;border:2px solid ' + SCRIPT_COLOR + ';border-radius:6px;padding:12px;z-index:99999;font-family:monospace;font-size:12px;color:#eee;box-shadow:0 4px 18px rgba(0,0,0,.5);';

        const h = document.createElement('div');
        h.style.cssText = 'font-weight:bold;margin-bottom:8px;color:' + SCRIPT_COLOR + ';';
        h.textContent = SCRIPT_LABEL + '  v' + VERSION;
        panel.appendChild(h);

        const note = document.createElement('div');
        note.style.cssText = 'background:#0e3a4f;color:#e3edf2;font-size:11px;line-height:1.45;padding:8px 10px;border-radius:4px;margin-bottom:8px;border-left:3px solid #ff7919;';
        note.textContent = 'A dispatched visit keeps its own copy of the forms. Repointing the job rules does not reach the engineer — only a redeploy does. Visits that have never been sent ("Not Sent") are skipped: they pick up the current version when they are first deployed.';
        panel.appendChild(note);

        const mkLabel = (t) => { const d = document.createElement('div'); d.style.cssText = 'margin:8px 0 3px;color:#9ad;'; d.textContent = t; return d; };

        panel.appendChild(mkLabel('Job source'));
        tabSelect = document.createElement('select');
        tabSelect.style.cssText = 'width:100%;background:#0a0a1a;color:#eee;border:1px solid #444;border-radius:4px;padding:5px;font-family:monospace;font-size:11px;';
        SOURCES.forEach(s => { const o = document.createElement('option'); o.value = s.value; o.textContent = s.label; tabSelect.appendChild(o); });
        panel.appendChild(tabSelect);

        panel.appendChild(mkLabel('Form families in scope (one per line)'));
        scopeBox = mkArea('Paste from repoint_lists/scope_forms_v2.txt — the 66 edited forms.\nA job is only redeployed if it holds one of these.', 5);
        panel.appendChild(scopeBox);

        panel.appendChild(mkLabel('Only visits dated on or after (DD/MM/YYYY, blank = no floor)'));
        fromBox = document.createElement('input');
        fromBox.type = 'text';
        fromBox.style.cssText = 'width:100%;background:#0a0a1a;color:#eee;border:1px solid #444;border-radius:4px;padding:5px;font-family:monospace;font-size:11px;';
        {
            const d = startOfMonth();
            fromBox.value = String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
        }
        fromBox.title = 'A visit still live from months ago is work nobody is doing — re-sending it only adds noise to an engineer\u2019s device. Defaults to the 1st of this month.';
        panel.appendChild(fromBox);

        panel.appendChild(mkLabel('Job numbers or ids (optional — overrides the job source)'));
        jobsBox = mkArea('One per line. Leave empty to scan the whole job source.', 3);
        panel.appendChild(jobsBox);

        const opts = document.createElement('div');
        opts.style.cssText = 'display:flex;flex-direction:column;gap:4px;margin:8px 0;';
        dryChk = mkCheck('Dry run (scan only, send nothing)', true, 'Counts what would be redeployed without touching a single visit.');
        testChk = mkCheck('Test site only', true, 'Only jobs whose site is "Test site" are acted on.');
        allFormsChk = mkCheck('Every form (ignore the scope list)', false, 'Redeploys any job with a live visit, whatever forms it holds. Off unless you mean it — a redeploy re-sends the visit to the engineer.');
        [dryChk, testChk, allFormsChk].forEach(c => opts.appendChild(c));
        panel.appendChild(opts);

        const row = document.createElement('div');
        row.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin:8px 0;';
        startBtn = mkBtn('Start', '#2d7a4f', start);
        stopBtn = mkBtn('Stop', '#8c3d3d', () => { stopRequested = true; log('Stopping after the current job…', '#e2a33c'); });
        resetBtn = mkBtn('Reset resume', '#555', () => { clearState(); log('Resume state cleared.', '#9ad'); refresh(); });
        [startBtn, stopBtn, resetBtn].forEach(b => row.appendChild(b));
        panel.appendChild(row);

        progressText = document.createElement('div');
        progressText.style.cssText = 'margin:6px 0;color:#9ad;font-size:11px;min-height:15px;';
        panel.appendChild(progressText);

        logArea = document.createElement('div');
        logArea.style.cssText = 'background:#0a0a1a;border:1px solid #333;border-radius:4px;padding:6px;height:190px;overflow:auto;font-size:11px;line-height:1.4;';
        panel.appendChild(logArea);

        document.body.appendChild(panel);
        jlRegisterPanel(panel, SCRIPT_ID, SCRIPT_LABEL, SCRIPT_COLOR, SCRIPT_DESC);
        refresh();
    }

    function log(msg, color) {
        if (!logArea) return;
        const d = document.createElement('div');
        d.style.color = color || '#ccc';
        d.textContent = new Date().toLocaleTimeString() + '  ' + msg;
        logArea.appendChild(d);
        while (logArea.childElementCount > LOG_MAX_LINES) logArea.removeChild(logArea.firstChild);
        logArea.scrollTop = logArea.scrollHeight;
    }

    function setProgress(t) { if (progressText) progressText.textContent = t + (progressNote ? '  —  ' + progressNote : ''); }
    renderProgress = () => { if (progressText && progressText.textContent) setProgress(progressText.textContent.split('  —  ')[0]); };

    function refresh() {
        if (!startBtn) return;
        const st = loadState();
        startBtn.textContent = st && st.at ? 'Resume (' + st.at + '/' + st.total + ')' : 'Start';
        startBtn.disabled = running;
        stopBtn.disabled = !running;
        startBtn.style.opacity = running ? '0.5' : '1';
        stopBtn.style.opacity = running ? '1' : '0.5';
    }

    // =======================================================================
    // The run
    // =======================================================================
    async function start() {
        if (running) return;

        const scopeSet = allFormsChk.input.checked ? null : parseScope(scopeBox.value);
        if (!allFormsChk.input.checked && (!scopeSet || !scopeSet.size)) {
            log('Paste the form families in scope, or tick "Every form" if you really mean every job.', '#e2a33c');
            return;
        }

        const dryRun = dryChk.input.checked;
        const testOnly = testChk.input.checked;
        let onOrAfter = null;
        const fromRaw = (fromBox.value || '').trim();
        if (fromRaw) {
            onOrAfter = visitDate(fromRaw);
            if (!onOrAfter) { log('Could not read "' + fromRaw + '" as DD/MM/YYYY — fix it or clear the box.', '#e2a33c'); running = false; refresh(); return; }
        }
        const tab = tabSelect.value;
        const pasted = jobsBox.value.split('\n').map(s => s.trim()).filter(Boolean);

        running = true; stopRequested = false; refresh();
        log('--- ' + (dryRun ? 'DRY RUN' : 'LIVE RUN') + (testOnly ? ' (Test site only)' : '') +
            (onOrAfter ? ' (visits on or after ' + fromRaw + ')' : ' (no date floor)') + ' ---', '#9ad');

        const counts = {
            scanned: 0, redeployed: 0, visitsSent: 0, failed: 0,
            skipNotSent: 0, skipNoLive: 0, skipNoScope: 0, skipSite: 0, skipTooOld: 0, errors: 0
        };
        let actions = [];
        let part = 0;
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

        const flush = (force) => {
            if (!actions.length) return;
            if (!force && actions.length < FLUSH_EVERY) return;
            part++;
            downloadText('jl-redeploy-visits-' + stamp + '-part' + String(part).padStart(3, '0') + '.jsonl',
                actions.map(a => JSON.stringify(a)).join('\n') + '\n');
            log('Wrote part ' + part + ' (' + actions.length + ' rows)', '#7a9');
            actions = [];
        };

        try {
            let jobs, state = loadState();

            if (state && state.jobs && state.stamp) {
                jobs = state.jobs;
                log('Resuming at ' + state.at + '/' + jobs.length, '#9ad');
            } else {
                if (pasted.length) {
                    jobs = pasted.map(p => ({ id: /^\d+$/.test(p) ? Number(p) : null, number: p, site: '' }));
                    // A pasted entry carries no site of its own. Numbers have to be resolved to
                    // ids anyway, and the Test-site guard needs a site for EVERY job or it would
                    // silently skip the lot — so index whenever anything is still missing one.
                    const needsIndex = jobs.some(j => !j.id) || testOnly;
                    if (needsIndex) {
                        log('Resolving ' + jobs.length + ' entries against the job list…', '#9ad');
                        const index = await buildJobIndex('All');
                        const byNumber = new Map(index.map(j => [j.number.toUpperCase(), j]));
                        const byId = new Map(index.map(j => [j.id, j]));
                        jobs = jobs.map(j => byId.get(j.id) || byNumber.get(j.number.toUpperCase()) || j);
                        const missing = jobs.filter(j => !j.id);
                        if (missing.length) log(missing.length + ' entries did not resolve and will be skipped', '#e2a33c');
                        const siteless = jobs.filter(j => j.id && !j.site).length;
                        if (siteless && testOnly) log(siteless + ' resolved without a site — the Test-site guard will skip those', '#e2a33c');
                        jobs = jobs.filter(j => j.id);
                    }
                } else {
                    jobs = await buildJobIndex(tab);
                }
                log('Jobs to scan: ' + jobs.length, '#9ad');
                state = { at: 0, total: jobs.length, jobs, stamp };
                saveState(state);
            }

            for (let i = state.at; i < jobs.length; i++) {
                if (stopRequested) { log('Stopped at ' + i + '/' + jobs.length, '#e2a33c'); break; }
                const job = jobs[i];
                setProgress('Job ' + (i + 1) + '/' + jobs.length + '  ' + (job.number || job.id) +
                    '  •  redeployed ' + counts.redeployed + ' (' + counts.visitsSent + ' visits)' +
                    (counts.failed ? '  •  failed ' + counts.failed : ''));

                if (testOnly && String(job.site || '').trim().toLowerCase() !== TEST_SITE) {
                    counts.skipSite++;
                    state.at = i + 1; saveState(state);
                    continue;
                }

                try {
                    const visits = await visitsFor(job.id);
                    let plan = planFor(visits, null, null, onOrAfter);

                    if (plan.action === 'redeploy' && scopeSet) {
                        // Only now is a second call worth making — on the sample this was ~2.5%
                        // of jobs, so the scan stays one GET per job for almost all of them.
                        const names = (await jobForms(job.id)).map(f => f.FormName);
                        plan = planFor(visits, names, scopeSet, onOrAfter);
                    }

                    if (plan.action === 'skip') {
                        if (plan.reason === 'too-old') counts.skipTooOld++;
                        else if (plan.reason === 'not-sent') counts.skipNotSent++;
                        else if (plan.reason === 'no-scope-form') counts.skipNoScope++;
                        else counts.skipNoLive++;
                        actions.push({ job: job.number, jobId: job.id, action: 'skip', reason: plan.reason, visits: plan.visits });
                    } else {
                        counts.redeployed++;
                        for (const v of plan.visits) {
                            if (dryRun) {
                                counts.visitsSent++;
                                actions.push({ job: job.number, jobId: job.id, action: 'would-redeploy', visitId: v.id, status: v.status, start: v.start, engineer: v.engineer });
                            } else {
                                const r = await redeployVisit(v.id);
                                if (r.ok) {
                                    counts.visitsSent++;
                                    actions.push({ job: job.number, jobId: job.id, action: 'redeployed', visitId: v.id, status: v.status, start: v.start, engineer: v.engineer });
                                } else {
                                    counts.failed++;
                                    actions.push({ job: job.number, jobId: job.id, action: 'failed', visitId: v.id, status: v.status, error: r.message });
                                    log('FAILED ' + (job.number || job.id) + ' visit ' + v.id + ': ' + r.message, '#e26a6a');
                                }
                            }
                        }
                        log((dryRun ? 'would redeploy ' : 'redeployed ') + (job.number || job.id) + ' — ' +
                            plan.visits.map(v => v.id + ' (' + v.status + ')').join(', '), dryRun ? '#9ad' : '#7ad18f');
                    }
                } catch (e) {
                    if (e.name === 'SessionError') throw e;
                    counts.errors++;
                    actions.push({ job: job.number, jobId: job.id, action: 'error', error: String(e.message || e) });
                    log('ERROR ' + (job.number || job.id) + ': ' + (e.message || e), '#e26a6a');
                }

                counts.scanned++;
                state.at = i + 1; saveState(state);
                flush(false);
            }

            flush(true);
            log('--- done --- scanned ' + counts.scanned +
                ', redeployed ' + counts.redeployed + ' jobs / ' + counts.visitsSent + ' visits' +
                ', failed ' + counts.failed +
                ', skipped: too-old ' + counts.skipTooOld + ', not-sent ' + counts.skipNotSent + ', no-live-visit ' + counts.skipNoLive +
                ', no-scope-form ' + counts.skipNoScope + ', other-site ' + counts.skipSite +
                ', errors ' + counts.errors, '#7ad18f');
            if (state.at >= jobs.length) clearState();
        } catch (e) {
            flush(true);
            log('STOPPED: ' + (e.message || e), '#e26a6a');
            if (e.name === 'SessionError') log('Log back in to Joblogic, reload, then Resume.', '#e2a33c');
        } finally {
            running = false;
            setProgress('');
            refresh();
        }
    }

    // =======================================================================
    // Boot
    // =======================================================================
    function boot() {
        if (document.getElementById('jl-launch-' + SCRIPT_ID)) return;
        if (!document.body) return;
        createUI();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();

    // The job list and the planner both render late; re-assert the dock button if a re-render
    // drops it.
    const mo = new MutationObserver(() => { if (!document.getElementById('jl-launch-' + SCRIPT_ID)) boot(); });
    if (document.body) mo.observe(document.body, { childList: true });

    // Exposed for the boot-check harness and the planner unit tests.
    window.__jlRedeployVisits = { planFor, familyOf, parseScope, visitDate, startOfMonth, VERSION };
})();
