// ==UserScript==
// @name         Joblogic - Cancel Old Open Visits
// @namespace    http://tampermonkey.net/
// @version      3.3
// @description  Cancels visits still open on the jobs in the current Jobs list filter (default: closed jobs only, any date). Reads visit statuses from the list so only affected jobs are looked up. Collapses to a launcher button in the shared dock (drag to reorder).
// @match        https://go.joblogic.com/Job
// @match        https://go.joblogic.com/Job?*
// @grant        none
// @run-at       document-idle
// @downloadURL  https://raw.githubusercontent.com/joesegal-ops/TMJSScripts/main/JL%20POs/joblogic-cancel-old-visits.user.js
// @updateURL    https://raw.githubusercontent.com/joesegal-ops/TMJSScripts/main/JL%20POs/joblogic-cancel-old-visits.user.js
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
    // A small help banner prepended inside a panel the first time it opens.
    function jlHelpBanner(text) {
        const b = document.createElement('div');
        b.className = 'jl-help-banner';
        b.style.cssText = 'background:#0e3a4f;color:#e3edf2;font-family:"Open Sans",sans-serif;font-size:11px;line-height:1.45;padding:8px 10px;border-radius:4px;margin:0 0 8px 0;border-left:3px solid #ff7919;';
        b.textContent = text;
        return b;
    }
    // Collapse a panel to a dock button. panelEl = the OUTERMOST element of the
    // script's floating UI. desc = on-hover + in-panel summary text.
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

    const SCRIPT_ID = 'cancel-old-visits';
    const SCRIPT_LABEL = '🗑 Cancel Open Visits';
    const SCRIPT_COLOR = '#4c9f01';
    const SCRIPT_VERSION = (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) || '3.3';
    const SCRIPT_DESC = 'Cancels visits still open (New, Read, Not Sent, Accepted, Travelling, On Site, Left Site) on the jobs in the current list filter — by default only on closed jobs, any date. Reads visit statuses from the list itself, so only jobs that need it are looked up. Apply a filter first, then Start.';

    console.log('[JL-CancelVisits] Script loaded');

    // --- CONFIG ---
    const LIST_PAGE_SIZE = 2000;          // SearchJsonData honours big pages
    const DELAY_BETWEEN_REQUESTS = 1400;  // Azure WAF pace (~100 req/min per IP)
    const WAF_BACKOFF = [3000, 6000, 12000, 20000];
    const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

    // Open visit statuses (matched against StatusDescription, lower-cased)
    const OPEN_STATUS_NAMES = ['new', 'read', 'not sent', 'accepted', 'travelling', 'on site', 'left site'];
    // Closed job status codes (from /api/Job/GetStatusesForDropdown):
    // Y Completed, C Costed, S Reqs. Invoice, I Invoiced, X Cancelled, F Paid
    const CLOSED_JOB_STATUS_IDS = ['Y', 'C', 'S', 'I', 'X', 'F'];

    // --- STATE ---
    let panel, logArea, startBtn, stopBtn, progressText;
    let running = false;

    // --- UI ---
    function makeCheck(id, label, checked) {
        const l = document.createElement('label');
        l.style.cssText = 'margin-left:12px;font-size:11px;white-space:nowrap;';
        const c = document.createElement('input');
        c.type = 'checkbox';
        c.id = id;
        c.checked = checked;
        l.appendChild(c);
        l.appendChild(document.createTextNode(' ' + label));
        return l;
    }

    function createUI() {
        if (document.getElementById('jl-cancel-visits-panel')) return;

        panel = document.createElement('div');
        panel.id = 'jl-cancel-visits-panel';
        const container = document.createElement('div');
        container.style.cssText = 'position:fixed;top:10px;right:10px;z-index:99999;background:#1a1a2e;color:#eee;border-radius:8px;padding:16px;width:560px;max-height:80vh;display:flex;flex-direction:column;font-family:monospace;font-size:12px;box-shadow:0 4px 20px rgba(0,0,0,0.5);';

        const header = document.createElement('div');
        header.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;';
        const title = document.createElement('strong');
        title.style.fontSize = '14px';
        title.textContent = 'Cancel Open Visits v' + SCRIPT_VERSION;
        const closeBtn = document.createElement('button');
        closeBtn.style.cssText = 'background:none;border:none;color:#eee;font-size:18px;cursor:pointer;';
        closeBtn.textContent = 'X';
        closeBtn.addEventListener('click', () => { panel.style.display = 'none'; });
        header.appendChild(title);
        header.appendChild(closeBtn);

        const progressDiv = document.createElement('div');
        progressDiv.style.marginBottom = '10px';
        progressText = document.createElement('span');
        progressText.style.color = '#0fa';
        progressText.textContent = 'Ready. Filter the Jobs list, then click Start.';
        progressDiv.appendChild(progressText);

        const controlsDiv = document.createElement('div');
        controlsDiv.style.cssText = 'margin-bottom:10px;display:flex;flex-wrap:wrap;align-items:center;row-gap:6px;';
        startBtn = document.createElement('button');
        startBtn.style.cssText = 'background:#0a8;color:#fff;border:none;padding:8px 16px;border-radius:4px;cursor:pointer;margin-right:8px;';
        startBtn.textContent = 'Start';
        startBtn.addEventListener('click', startProcess);
        stopBtn = document.createElement('button');
        stopBtn.style.cssText = 'background:#a33;color:#fff;border:none;padding:8px 16px;border-radius:4px;cursor:pointer;display:none;';
        stopBtn.textContent = 'Stop';
        stopBtn.addEventListener('click', () => { running = false; });
        controlsDiv.appendChild(startBtn);
        controlsDiv.appendChild(stopBtn);
        controlsDiv.appendChild(makeCheck('jl-cancel-dryrun', 'Dry Run (preview only)', true));
        controlsDiv.appendChild(makeCheck('jl-cancel-closedonly', 'Closed jobs only', true));
        controlsDiv.appendChild(makeCheck('jl-cancel-olderweek', 'Only visits > 7 days old', false));

        logArea = document.createElement('div');
        logArea.style.cssText = 'flex:1;overflow-y:auto;max-height:50vh;background:#111;padding:8px;border-radius:4px;white-space:pre-wrap;line-height:1.5;';

        container.appendChild(header);
        container.appendChild(progressDiv);
        container.appendChild(controlsDiv);
        container.appendChild(logArea);
        panel.appendChild(container);
        document.body.appendChild(panel);
        jlRegisterPanel(panel, SCRIPT_ID, SCRIPT_LABEL, SCRIPT_COLOR, SCRIPT_DESC);

        console.log('[JL-CancelVisits] Panel created');
    }

    function log(msg, color) {
        color = color || '#ccc';
        const line = document.createElement('div');
        line.style.color = color;
        line.textContent = '[' + new Date().toLocaleTimeString() + '] ' + msg;
        logArea.appendChild(line);
        logArea.scrollTop = logArea.scrollHeight;
    }

    function setProgress(msg) {
        progressText.textContent = msg;
    }

    function sleep(ms) {
        return new Promise(function (resolve) { setTimeout(resolve, ms); });
    }

    // --- HTTP (paced, retries the Azure WAF's HTML 403s) ---
    let lastRequestAt = 0;
    async function jlFetch(url, opts) {
        for (let attempt = 0; ; attempt++) {
            const wait = lastRequestAt + DELAY_BETWEEN_REQUESTS - Date.now();
            if (wait > 0) await sleep(wait);
            lastRequestAt = Date.now();
            const resp = await fetch(url, Object.assign({ credentials: 'same-origin' }, opts || {}));
            const ct = resp.headers.get('content-type') || '';
            if (resp.status === 403 && !/json/i.test(ct) && attempt < WAF_BACKOFF.length && running) {
                setProgress('Rate-limited — retrying in ' + WAF_BACKOFF[attempt] / 1000 + 's');
                await sleep(WAF_BACKOFF[attempt]);
                continue;
            }
            if (!resp.ok) throw new Error('HTTP ' + resp.status);
            if (!/json/i.test(ct)) throw new Error('Non-JSON response — logged out of Joblogic?');
            return resp.json();
        }
    }

    function getCsrf() {
        const el = document.querySelector('input[name="__RequestVerificationToken"]');
        return el ? el.value : '';
    }

    // --- HELPERS ---

    // The Job list's filter component (parent of jl-paging) builds the exact
    // SearchJsonData body for the current filter via getMappedParams().
    function getSearchParams() {
        let paging = null;
        for (const el of document.querySelectorAll('*')) {
            if (el.__vue__?.$options?.name === 'jl-paging') { paging = el.__vue__; break; }
        }
        let vm = paging && paging.$parent;
        while (vm && typeof vm.getMappedParams !== 'function') vm = vm.$parent;
        if (!vm) return null;
        return JSON.parse(JSON.stringify(vm.getMappedParams()));
    }

    // Pull every job row in the current filter, in big pages. Each row carries
    // Visits[] = [{StatusId, StatusDescription, EngineerName, ...}] (no visit id/date).
    async function collectAllJobRows() {
        const params = getSearchParams();
        if (!params) throw new Error('Could not read the Jobs list filter — are you on the Jobs page?');
        const rows = [];
        const seen = new Set();
        let page = 1, total = Infinity;
        while (rows.length < total && running) {
            setProgress('Reading job list… ' + rows.length + (isFinite(total) ? '/' + total : ''));
            const body = Object.assign({}, params, { PageIndex: page, PageSize: LIST_PAGE_SIZE });
            const data = await jlFetch('/api/Job/SearchJsonData', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                    '__RequestVerificationToken': getCsrf()
                },
                body: JSON.stringify(body)
            });
            if (data.success === false) throw new Error('Job search failed: ' + (data.errors || []).join('; '));
            const ad = data.AdditionalData || {};
            const jobs = ad.Jobs || [];
            total = ad.TotalCount || 0;
            for (const j of jobs) {
                if (!seen.has(j.Id)) { seen.add(j.Id); rows.push(j); }
            }
            log('List page ' + page + ': ' + jobs.length + ' jobs (' + rows.length + '/' + total + ')');
            if (!jobs.length) break;
            page++;
        }
        return rows;
    }

    function isOpenStatus(desc) {
        return OPEN_STATUS_NAMES.indexOf(String(desc || '').trim().toLowerCase()) !== -1;
    }

    // Does the list row show (or possibly hide) an open visit?
    function rowNeedsLookup(row) {
        const listed = row.Visits || [];
        if (listed.some(v => isOpenStatus(v.StatusDescription))) return 'open';
        // The list can show fewer visits than NoOfVisits — check those jobs properly.
        if ((row.NoOfVisits || 0) > listed.length) return 'unlisted';
        return null;
    }

    // Fetch visits for a job (has Id, StartDate, CanCancel)
    async function fetchVisitsForJob(jobId) {
        const data = await jlFetch('/api/Visit/GetVisitsJson?jobId=' + jobId + '&isActive=true&pageIndex=1&pageSize=200', {
            headers: { 'X-Requested-With': 'XMLHttpRequest' }
        });
        return (data.AdditionalData && data.AdditionalData.Visits) ? data.AdditionalData.Visits : [];
    }

    // Cancel a visit — same call as the Cancel action on the job's Visits tab.
    // (CancelVirtualVisit is only for team "virtual" visits: on a normal visit it
    // returns success:true and changes nothing.) Needs the anti-forgery header,
    // else HTTP 400. Visit cancellation reasons are "Not Required" on this tenant.
    async function cancelVisit(visitId, jobId) {
        const url = '/api/Visit/JobCancelVisit/' + visitId + '?jobId=' + jobId + '&pageSize=200&pageIndex=1';
        const result = await jlFetch(url, {
            method: 'POST',
            headers: {
                'X-Requested-With': 'XMLHttpRequest',
                '__RequestVerificationToken': getCsrf()
            }
        });
        if (result.success === false) {
            throw new Error(result.Message || result.errors?.join(', ') || 'API returned failure');
        }
        return result;
    }

    // Parse DD/MM/YYYY[ HH:mm] from the API
    function parseVisitDate(dateStr) {
        if (!dateStr) return null;
        const m = String(dateStr).match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?$/);
        if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0));
        const d = new Date(dateStr);
        return isNaN(d.getTime()) ? null : d;
    }

    // --- JOB STATUS RESTORE ---
    // Cancelling the last open visit on a closed job makes Joblogic flip the job
    // back to "New Job" (DateComplete is kept). After cancelling we re-read the
    // job and, if its status moved, put it back via the job edit form.

    // Job detail page HTML (paced like every other request)
    async function fetchJobPage(jobId) {
        for (let attempt = 0; ; attempt++) {
            const wait = lastRequestAt + DELAY_BETWEEN_REQUESTS - Date.now();
            if (wait > 0) await sleep(wait);
            lastRequestAt = Date.now();
            const resp = await fetch('/Job/Detail/' + jobId, { credentials: 'same-origin' });
            if (resp.status === 403 && attempt < WAF_BACKOFF.length) { await sleep(WAF_BACKOFF[attempt]); continue; }
            if (!resp.ok) throw new Error('Job page HTTP ' + resp.status);
            return resp.text();
        }
    }

    // The job's state object embedded in its detail page
    function extractJobState(html, jobId) {
        const i = html.indexOf('"Id":' + jobId);
        if (i < 0) throw new Error('job data not found on the job page');
        let depth = 0, start = -1;
        for (let p = i; p >= 0; p--) {
            const c = html[p];
            if (c === '}') depth++;
            else if (c === '{') { if (depth === 0) { start = p; break; } depth--; }
        }
        let d = 0, inStr = false, esc = false, end = -1;
        for (let j = start; j < html.length; j++) {
            const c = html[j];
            if (esc) { esc = false; continue; }
            if (c === '\\') { esc = true; continue; }
            if (c === '"') { inStr = !inStr; continue; }
            if (inStr) continue;
            if (c === '{') d++;
            else if (c === '}') { d--; if (d === 0) { end = j + 1; break; } }
        }
        if (start < 0 || end < 0) throw new Error('job data not parseable');
        return JSON.parse(html.slice(start, end));
    }

    // Re-post the job's own edit form with only StatusId changed
    async function postJobStatus(html, job, statusId) {
        const tm = html.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/);
        const token = tm ? tm[1] : getCsrf();
        const e = [];
        const push = (k, v) => e.push([k, v == null ? '' : String(v)]);
        push('Id', job.Id);
        push('AssignedToUserId', job.AssignedToUserId);
        const tags = Array.isArray(job.TagIds) ? job.TagIds
            : (Array.isArray(job.Tags) ? job.Tags.map(t => t.Id || t.TagId || t) : []);
        tags.map(String).forEach((id, i) => push('TagIds[' + i + ']', id));
        push('TradeId', job.TradeId);
        push('IsRecuring', job.IsRecuring);
        push('JobTypeId', job.JobTypeId);
        push('StatusId', statusId);
        for (const k of ['Description', 'DateLogged', 'AppointmentDate', 'TargetCompletionDate', 'DateComplete',
            'TargetAttendanceDate', 'NextContactDate']) push(k, job[k]);
        const fc = job.JobFaultCode || {};
        for (const k of ['ReportedFaultCodeId', 'ReportedFaultCodeName', 'ReportedSubFaultCodeId', 'ReportedSubFaultCodeName',
            'ActualFaultCodeId', 'ActualFaultCodeName', 'ActualSubFaultCodeId', 'ActualSubFaultCodeName']) push('JobFaultCode[' + k + ']', fc[k]);
        for (const k of ['JobCategoryId', 'PriorityId', 'OrderNumber', 'CustomReference', 'IsRequireApproval',
            'CompletionTimeSinceOnSite', 'JobUserReferenceFieldValue', 'JobUserReferenceDropdownListValue',
            'CustomerContractId', 'ProjectNumber', 'MilestoneId', 'ProjectMilestoneId', 'ProjectId',
            'BaseCurrencyCode', 'BaseCurrencyName', 'ToCurrencyCode', 'ToCurrencyName', 'ConversionRate',
            'ExchangeRateDate', 'IsEnabledMultipleCurrencies', 'PreferredCurrencyId', 'CustomerId',
            'IsAssociatedCustomer']) push(k, job[k]);
        const result = await jlFetch('/api/Job/EditDetail', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                'X-Requested-With': 'XMLHttpRequest',
                'Accept': 'application/json',
                '__RequestVerificationToken': token
            },
            body: e.map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&')
        });
        if (result.success === false) throw new Error(result.Message || 'job save refused');
    }

    // Returns null if the status didn't move, else a description of what was done
    async function restoreJobStatus(jobId, wantStatusId) {
        const html = await fetchJobPage(jobId);
        const job = extractJobState(html, jobId);
        if (job.StatusId === wantStatusId) return null;
        const movedTo = job.StatusId;
        let lastErr = null;
        for (let attempt = 0; attempt < 2; attempt++) {   // a stray HTTP 400 clears on a fresh retry
            try {
                const h = attempt ? await fetchJobPage(jobId) : html;
                await postJobStatus(h, attempt ? extractJobState(h, jobId) : job, wantStatusId);
                lastErr = null;
                break;
            } catch (e) { lastErr = e; await sleep(2500); }
        }
        if (lastErr) throw new Error('Joblogic moved the job to ' + movedTo + ' and putting it back failed: ' + lastErr.message);
        const check = extractJobState(await fetchJobPage(jobId), jobId);
        if (check.StatusId !== wantStatusId) throw new Error('Joblogic moved the job to ' + movedTo + '; restore did not stick (now ' + check.StatusId + ')');
        return movedTo;
    }

    // --- MAIN PROCESS ---

    async function startProcess() {
        if (running) return;
        running = true;
        startBtn.style.display = 'none';
        stopBtn.style.display = 'inline-block';
        logArea.innerHTML = '';

        const dryRun = document.getElementById('jl-cancel-dryrun').checked;
        const closedOnly = document.getElementById('jl-cancel-closedonly').checked;
        const olderWeek = document.getElementById('jl-cancel-olderweek').checked;
        const cutoff = new Date(Date.now() - ONE_WEEK_MS);

        log(dryRun ? 'DRY RUN MODE - No changes will be made' : 'LIVE MODE - Visits will be cancelled!', dryRun ? '#ff0' : '#f55');
        log('Open statuses: ' + OPEN_STATUS_NAMES.join(', '), '#888');
        log('Jobs: ' + (closedOnly ? 'closed only (' + CLOSED_JOB_STATUS_IDS.join(',') + ')' : 'any status')
            + ' | Visits: ' + (olderWeek ? 'scheduled before ' + cutoff.toLocaleDateString('en-GB') : 'any date'), '#888');

        let visitsCancelled = 0, cantCancel = 0, errors = 0, lookedUp = 0, jobsRestored = 0;
        const restoreFailed = [];

        try {
            // Step 1: read the whole filtered list (visit statuses come with it)
            const rows = await collectAllJobRows();
            if (!running) { log('Stopped by user.', '#f55'); return; }
            if (!rows.length) { log('No jobs in the current filter.', '#f55'); return; }

            // Step 2: pre-filter from the list
            const inScope = closedOnly ? rows.filter(r => CLOSED_JOB_STATUS_IDS.indexOf(r.StatusId) !== -1) : rows;
            const candidates = [];
            let unlisted = 0;
            for (const r of inScope) {
                const why = rowNeedsLookup(r);
                if (why) { candidates.push(r); if (why === 'unlisted') unlisted++; }
            }
            log('Jobs in filter: ' + rows.length + (closedOnly ? ' | closed: ' + inScope.length : ''), '#0af');
            log('Jobs to check: ' + candidates.length + ' (' + (candidates.length - unlisted) + ' show an open visit, '
                + unlisted + ' have visits the list doesn\'t show)', '#0fa');
            log('');

            // Step 3: look up only those jobs and cancel their open visits
            for (let i = 0; i < candidates.length && running; i++) {
                const job = candidates[i];
                setProgress('Checking ' + (i + 1) + '/' + candidates.length + ': ' + job.JobNumber);
                try {
                    const visits = await fetchVisitsForJob(job.Id);
                    lookedUp++;
                    const targets = visits.filter(v => {
                        if (!isOpenStatus(v.StatusDescription)) return false;
                        if (!olderWeek) return true;
                        const d = parseVisitDate(v.StartDate);
                        return d && d < cutoff;
                    });
                    if (!targets.length) {
                        log(job.JobNumber + ' (' + job.StatusDescription + ') - nothing to cancel', '#666');
                        continue;
                    }
                    log(job.JobNumber + ' (' + job.StatusDescription + ') - ' + targets.length + ' open visit(s)', '#fa0');
                    const sent = [];

                    for (const visit of targets) {
                        if (!running) break;
                        const d = parseVisitDate(visit.StartDate);
                        log('  Visit #' + visit.Id + ' | ' + visit.EngineerName + ' | ' + visit.StatusDescription
                            + ' | ' + (d ? d.toLocaleDateString('en-GB') : visit.StartDate), '#fff');

                        if (!visit.CanCancel) {
                            log('    SKIPPED - Joblogic says it can\'t be cancelled', '#fa0');
                            cantCancel++;
                            continue;
                        }
                        if (dryRun) {
                            log('    [DRY RUN] Would cancel', '#ff0');
                            visitsCancelled++;
                            continue;
                        }
                        try {
                            await cancelVisit(visit.Id, job.Id);
                            sent.push(visit.Id);
                        } catch (e) {
                            log('    ERROR cancelling: ' + e.message, '#f55');
                            errors++;
                        }
                    }

                    // Joblogic can answer success:true without changing anything,
                    // so re-read the job's visits and count only real cancellations.
                    if (sent.length) {
                        const after = await fetchVisitsForJob(job.Id);
                        for (const id of sent) {
                            const now = after.find(v => v.Id === id);
                            const st = now ? now.StatusDescription : 'not found';
                            if (/^cancel/i.test(st)) {
                                log('    #' + id + ' Cancelled OK', '#0fa');
                                visitsCancelled++;
                            } else {
                                log('    #' + id + ' NOT cancelled - Joblogic still shows: ' + st, '#f55');
                                errors++;
                            }
                        }

                        // Put a closed job back if Joblogic reopened it.
                        if (CLOSED_JOB_STATUS_IDS.indexOf(job.StatusId) !== -1) {
                            try {
                                const movedTo = await restoreJobStatus(job.Id, job.StatusId);
                                if (movedTo) {
                                    log('    Job had moved to ' + movedTo + ' - put back to ' + job.StatusDescription, '#0fa');
                                    jobsRestored++;
                                }
                            } catch (e) {
                                log('    JOB STATUS NOT RESTORED - ' + e.message + ' (set it back to ' + job.StatusDescription + ' by hand)', '#f55');
                                restoreFailed.push(job.JobNumber);
                                errors++;
                            }
                        }
                    }
                } catch (e) {
                    log(job.JobNumber + ' - ERROR: ' + e.message, '#f55');
                    errors++;
                }
            }
            if (!running) log('Stopped by user.', '#f55');

            // Summary
            log('');
            log('========== SUMMARY ==========', '#0fa');
            log('Jobs in filter: ' + rows.length + ' | looked up: ' + lookedUp + '/' + candidates.length, '#0fa');
            log((dryRun ? 'Visits that would be cancelled: ' : 'Visits cancelled: ') + visitsCancelled, visitsCancelled > 0 ? '#0fa' : '#888');
            log('Skipped (can\'t cancel): ' + cantCancel, cantCancel > 0 ? '#fa0' : '#888');
            if (!dryRun) log('Jobs reopened by Joblogic and put back: ' + jobsRestored, '#888');
            if (restoreFailed.length) log('JOBS LEFT REOPENED - fix by hand: ' + restoreFailed.join(', '), '#f55');
            log('Errors: ' + errors, errors > 0 ? '#f55' : '#0fa');
            if (dryRun) log('(Dry run - no actual changes were made)', '#ff0');
            setProgress('Complete!');

        } catch (e) {
            log('Fatal error: ' + e.message, '#f55');
            setProgress('Error!');
        } finally {
            running = false;
            startBtn.style.display = 'inline-block';
            stopBtn.style.display = 'none';
        }
    }

    // --- INIT ---
    function init() {
        if (document.getElementById('jl-cancel-visits-panel')) return;
        if (!document.body) {
            setTimeout(init, 500);
            return;
        }
        createUI();
    }

    if (window.location.hostname === 'go.joblogic.com') {
        init();
    }
})();
