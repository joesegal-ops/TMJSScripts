// ==UserScript==
// @name         Joblogic - Project Invoicer (bulk create → approve → email)
// @namespace    http://tampermonkey.net/
// @version      1.36
// @description  Paste a list of Jobs + PO numbers (a job cell may hold several comma-separated job numbers — each is tried in order until one has something to invoice, and the empty £0 draft Joblogic leaves behind for an already-invoiced job is deleted automatically). Works through them ONE AT A TIME (create invoice → set Customer Order Number to "PROJ | PO-XXXX - SITEID | WW Paid|Member Paid", SITEID auto-derived from the job's site and the payer read from the Monday item's Client column (YES = WW Paid) → set every line on a Project-type job to nominal "202 - Projects Income" → approve → email → then updates the matching Monday item (Finance Stat → "Invoiced", Price Est. ← invoice net) → next), so Stop always leaves you at a known job and Start resumes from there. Default DRY-RUN: composes each email and stops for you to review + Send; tick "Auto-send" to send unattended. Logos: a 3rd column with the UP quote number makes it a member-logo row — payer and the Monday update use every item with that UP Ref Number on the "Members' logos Wework" board (Financial Status → Invoiced, PO Number, moved to the Invoiced group). Outputs a TSV you can paste straight into Google Sheets. Collapses to a launcher in the shared dock.
// @match        https://go.joblogic.com/Invoice
// @match        https://go.joblogic.com/Invoice?*
// @match        https://go.joblogic.com/Invoice/Detail/*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @connect      api.monday.com
// @run-at       document-idle
// @downloadURL  https://raw.githubusercontent.com/joesegal-ops/TMJSScripts/main/JL%20Projects/joblogic-project-invoicer.user.js
// @updateURL    https://raw.githubusercontent.com/joesegal-ops/TMJSScripts/main/JL%20Projects/joblogic-project-invoicer.user.js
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

    // Read the version straight from the userscript metadata so it never drifts
    // from the @version header (GM_info is available in Tampermonkey under any @grant).
    const VERSION = (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) ? GM_info.script.version : '';

    const SCRIPT_ID = 'project-invoicer';
    const SCRIPT_LABEL = '📧 Project Invoicer';
    const SCRIPT_COLOR = '#7A4FBF';
    const SCRIPT_DESC = 'Bulk-invoice Jobs to the customer. Paste "JobNumber <tab> PO" rows; the script creates each invoice, sets the Customer Order Number to "PROJ | PO-XXXX - SITEID", re-codes Project-job lines to 202 - Projects Income, approves it, then opens the email composer with the standard recipients. Dry-run by default (stops at each email for you to Send). Copy the results into Google Sheets when done.';

    // Recipients. UP accounts receivable is copied on every invoice, whoever the customer is.
    // WeWork invoices go to their central payments inbox; every other customer gets the
    // default email address on their Joblogic customer record (looked up per run).
    const AR_RECIPIENT = 'accounts.receivable@up-fm.com';
    const WEWORK_RECIPIENT = 'europepayments@wework.com';
    // A job is WeWork when its Joblogic CUSTOMER name says so — covers "WeWork Ltd" and the
    // per-building records like "Aviation House - WeWork". Decided off the customer, not the
    // Monday board, so the recipient is never wrong because a board lookup missed.
    const isWeWork = (customerName) => /wework/i.test(String(customerName || ''));

    const STATE_KEY = 'jl-project-invoicer-state';
    const LOG_KEY = 'jl-project-invoicer-log';   // persists the log across page navigations (email step reloads the page)
    function loadLog() { try { return JSON.parse(localStorage.getItem(LOG_KEY)) || []; } catch (e) { return []; } }
    function saveLog(lines) { try { localStorage.setItem(LOG_KEY, JSON.stringify(lines.slice(-400))); } catch (e) {} }
    const DELAY = 500;               // politeness delay between API calls (ms)
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));

    // --- Monday write-back (board "Projects - Main Board" — all customers, not just WeWork) ---
    const MONDAY_BOARD = 5084790211;         // LIVE board (test copy = 5108034019)
    const MB_FINANCE = 'color_mkvy3avs';    // Finance Stat. → "Invoiced"
    const MB_PRICE   = 'numbers_mkmk43k6';  // Price Est. (ex. VAT)
    const MB_PO      = 'text_mky86hyy';      // PO Number (primary match key)
    const MB_JOBREF  = 'text_mkyrcb16';      // Job Ref. (fallback match key)
    const MB_PMSTAT  = 'status';             // PM Stat. — "Complete" means leave the job as Invoiced
    const MB_CLIENT  = 'color_mky7yjmx';     // Client — WeWork / YES (old label, = WeWork) / Member → payer suffix, WeWork jobs only
    const MONDAY_TOKEN_KEY = 'jl-monday-token';   // Tampermonkey GM storage, set via a prompt (no DOM field → password managers can't clobber it)
    function mondayToken() { try { return GM_getValue(MONDAY_TOKEN_KEY, '') || ''; } catch (e) { return ''; } }

    // --- LOGOS mode (board "Members' logos Wework"). A pasted row with a 3rd column holding
    // the UP quote number ("Job <tab> PO <tab> UP02773") is a logo row: payer + Monday
    // write-back use EVERY logo item whose UP Ref Number = that quote, not the projects board.
    const LOGO_BOARD = 5085864777;
    const LB_UPREF   = 'text_mkz5518j';         // UP Ref Number (match key — many items share one quote)
    const LB_FIN     = 'color_mm0ahj9a';        // Financial Status → "Invoiced"
    const LB_PO      = 'text_mm15kkjr';         // PO Number ← the invoice's Customer Order No
    const LB_PAYER   = 'single_select2dyoprb';  // "Wework of Member Paid?" → Wework Paid / Member Paid
    const LB_INVOICED_GROUP = 'group_mm401wkk'; // "Invoiced" group
    const QUOTE_RE = /^UP\d{4,}$/i;

    // With @grant GM_xmlhttpRequest the script runs in TM's sandbox, so page globals
    // (e.g. JL's onClickShareEmail) live on unsafeWindow, not the sandbox `window`.
    const pageWin = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;

    // --- STATE (persisted across navigations) ---
    function loadState() { try { return JSON.parse(localStorage.getItem(STATE_KEY)); } catch (e) { return null; } }
    function saveState(s) { if (s) s.updatedAt = Date.now(); localStorage.setItem(STATE_KEY, JSON.stringify(s)); }
    // A "running" run with no activity for this long is treated as abandoned: it is NOT
    // auto-opened/resumed on page load (open the panel and press Start to resume it).
    const STALE_RUN_MS = 30 * 60 * 1000;
    function clearState() { localStorage.removeItem(STATE_KEY); }

    // --- UI refs ---
    let panel, inputArea, autoSendCheck, skipEmailCheck, mondayCheck, replaceDraftsCheck, startBtn, stopBtn, resetBtn, copyBtn, nextBtn, refillBtn, logArea, progressText, resultsArea;

    // =======================================================================
    // Helpers
    // =======================================================================
    function getToken() {
        const el = document.querySelector('input[name="__RequestVerificationToken"]');
        return el ? el.value : '';
    }
    function tokenFromHtml(html) {
        const m = html.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/);
        return m ? m[1] : '';
    }
    function nowStamp() {
        // DD/MM/YYYY HH:mm — matches Joblogic + pastes cleanly into Google Sheets (en-GB).
        const d = new Date();
        const p = n => String(n).padStart(2, '0');
        return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
    }
    // SITEID: strip whitespace, first 6 chars, upper. "120 Moorgate"->120MOO, "10 York Road"->10YORK
    function siteIdFrom(siteName) {
        return String(siteName || '').replace(/\s+/g, '').slice(0, 6).toUpperCase();
    }
    // CUSTOMER CODE: same shape as SITEID but off the customer name, and with punctuation
    // dropped so the reference stays clean. "Neko Health UK Limited"->NEKOHE, "Nat's House"->NATSHO.
    function customerCodeFrom(customerName) {
        return String(customerName || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase();
    }

    // Customer's default email address, from the Joblogic customer record.
    // /api/Customer/SearchJsonData searches by name; we confirm on CustomerId so a
    // name that matches several records can't send the invoice to the wrong one.
    // Cached per customer id for the run — the same customer repeats across rows.
    const customerEmailCache = {};
    async function customerEmail(customerName, customerId) {
        const key = String(customerId || customerName || '');
        if (!key) return '';
        if (customerEmailCache[key] !== undefined) return customerEmailCache[key];
        let email = '';
        try {
            const r = await fetch('/api/Customer/SearchJsonData', {
                method: 'POST', credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', '__RequestVerificationToken': getToken() },
                body: JSON.stringify({ SearchTerm: customerName, PageSize: 25, PageIndex: 1 }),
            });
            if (r.ok) {
                const list = (((await r.json()).AdditionalData || {}).Customers) || [];
                const hit = (customerId && list.find(c => String(c.Id) === String(customerId)))
                    || list.find(c => String(c.Name || '').toLowerCase() === String(customerName || '').toLowerCase());
                email = String((hit || {}).EmailAddress || '').trim();
            }
        } catch (e) {}
        customerEmailCache[key] = email;
        return email;
    }

    // Who this invoice emails. AR is always copied. Never throws — a missing customer
    // email returns just AR plus a reason, so the caller can flag it instead of guessing.
    async function recipientsFor(job) {
        if (isWeWork(job.customerName)) return { list: [WEWORK_RECIPIENT, AR_RECIPIENT], why: 'WeWork' };
        const email = await customerEmail(job.customerName, job.customerId);
        if (!email) return { list: [AR_RECIPIENT], why: 'no email on customer record', missing: true };
        return { list: [email, AR_RECIPIENT], why: job.customerName };
    }

    // Normalise a WeWork-style PO to "PO-<number>" however it was pasted ("01054251",
    // "po 01054251", "PO-01054251" all → "PO-01054251").
    // Other customers use their OWN reference formats ("OUK056526" at Avis Budget Group),
    // so anything that isn't a bare number or already PO-prefixed is passed through
    // verbatim — forcing "PO-" onto it put a wrong reference on the invoice and broke the
    // Monday lookup, which matches on this same value.
    function formatPO(raw) {
        const t = String(raw || '').trim();
        if (!t) return '';
        if (/^PO[-\s:]*/i.test(t)) return 'PO-' + t.replace(/^PO[-\s:]*/i, '');
        if (/^\d+$/.test(t)) return 'PO-' + t;
        return t;
    }
    // WeWork: "PROJ | PO-01054251 - 8DEVON | WW Paid" — the SITE code, because WeWork is one
    // customer across many buildings and their payments team keys on the building; plus the
    // payer suffix from the Monday Client column.
    // Everyone else: "PROJ | PO-01054251 - NEKOHE" — the CUSTOMER code, no payer suffix
    // (WW Paid / Member Paid is a WeWork concept and means nothing to another customer).
    function buildReference(po, siteId, payer, job) {
        const ww = isWeWork(job && job.customerName);
        const code = ww ? siteId : (customerCodeFrom(job && job.customerName) || siteId);
        return `PROJ | ${formatPO(po)} - ${code}` + (ww && payer ? ` | ${payer}` : '');
    }

    async function fetchText(url) {
        const r = await fetch(url, { credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } });
        if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
        return r.text();
    }

    // =======================================================================
    // API: resolve / create / set order number / approve
    // =======================================================================
    async function resolveJob(jobNumber) {
        const r = await fetch('/api/Job/SearchJsonData', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', '__RequestVerificationToken': getToken() },
            body: JSON.stringify({ SearchTerm: jobNumber, PageSize: 10, PageIndex: 1, EngineerType: 0, IncludePPMJobs: true, IncludeReactiveJobs: true }),
        });
        if (!r.ok) throw new Error('SearchJsonData HTTP ' + r.status);
        const j = await r.json();
        const jobs = (j.AdditionalData && j.AdditionalData.Jobs) || [];
        if (!jobs.length) throw new Error('Job not found: "' + jobNumber + '"');
        // Prefer an exact JobNumber match; else take the first hit.
        const exact = jobs.find(x => String(x.JobNumber).toLowerCase() === jobNumber.toLowerCase());
        const job = exact || jobs[0];
        return { jobId: job.Id, jobNumber: job.JobNumber, siteName: job.SiteName || '', jobType: job.TypeDescription || '',
                 customerName: job.CustomerName || '', customerId: job.CustomerId || '',
                 status: job.StatusDescription || job.JobStatusDescription || '' };
    }

    async function createInvoice(jobId) {
        const r = await fetch('/Invoice/Create?jobId=' + encodeURIComponent(jobId), {
            method: 'GET', credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' },
        });
        const txt = await r.text();
        let json = null; try { json = JSON.parse(txt); } catch (e) {}
        if (json && json.success === false) throw new Error('Create failed: ' + (json.Message || (json.errors || []).join('; ')));
        const url = (json && json.redirectUrl) || r.url || '';
        const m = String(url).match(/\/Invoice\/Detail\/(\d+)/);
        if (!m) throw new Error('Could not read new invoice id from create response');
        return m[1];
    }

    // Set the Customer Order Number via the InvoiceDetailForm (POST /api/Invoice).
    async function setOrderNumber(invoiceId, reference) {
        const html = await fetchText('/Invoice/Detail/' + invoiceId);
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const form = doc.getElementById('InvoiceDetailForm');
        if (!form) throw new Error('InvoiceDetailForm not found on invoice ' + invoiceId);
        const token = (form.querySelector('input[name="__RequestVerificationToken"]') || {}).value || tokenFromHtml(html);
        const entries = [...form.querySelectorAll('[name]')].map(el => {
            let v = el.type === 'checkbox' ? (el.checked ? 'true' : 'false') : (el.value || '');
            if (el.name === 'OrderNumber') v = reference;
            return [el.name, v];
        });
        if (!entries.some(([k]) => k === 'OrderNumber')) entries.push(['OrderNumber', reference]);
        const body = entries.map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
        const r = await fetch('/api/Invoice', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', '__RequestVerificationToken': token },
            body,
        });
        const txt = await r.text();
        let json = {}; try { json = JSON.parse(txt); } catch (e) {}
        if (!r.ok || json.success === false) throw new Error('Set order number failed: ' + (json.Message || (json.errors || []).join('; ') || ('HTTP ' + r.status)));
        return true;
    }

    // The human-facing Invoice Number (e.g. "002132") is only assigned on Approve — a
    // draft's title is "Draft - Invoice - JobLogic", an approved one "002132 - Invoice -
    // JobLogic". Parse that leading token (ignoring "Draft").
    function invoiceNumberFromTitle(title) {
        const m = String(title || '').match(/^\s*([^<]*?)\s*-\s*Invoice\b/i);
        const v = m ? m[1].trim() : '';
        return /draft/i.test(v) ? '' : v;
    }
    // Fetch the approved invoice's detail page and read its number from the <title>.
    async function fetchInvoiceNumber(invoiceId) {
        try {
            const html = await fetchText('/Invoice/Detail/' + invoiceId);
            const m = html.match(/<title>([\s\S]*?)<\/title>/i);
            return invoiceNumberFromTitle(m ? m[1] : '');
        } catch (e) { return ''; }
    }

    // =======================================================================
    // Nominal code: lines on a Project-type job → "202 - Projects Income"
    // (same rule as the standalone "Project Invoice Lines → 202" script). Done on the
    // DRAFT, before approve, through the line-edit modal's own form.
    // =======================================================================
    const PROJECT_JOB_TYPE = 'Project';
    const PROJECT_NOMINAL_MATCH = /^202\s*-\s*Projects Income$/i;
    const PROJECT_NOMINAL_FALLBACK = { Id: 'c5f5ae48-c11a-431a-a9a9-c28e149aee97', Description: '202 - Projects Income' };
    let projectNominalPromise = null;
    function getProjectNominal() {
        if (!projectNominalPromise) {
            projectNominalPromise = fetchText('/NominalCode/GetNominalCodes')
                .then(t => JSON.parse(t))
                .then(list => (Array.isArray(list) && list.find(n => PROJECT_NOMINAL_MATCH.test(n.Description))) || PROJECT_NOMINAL_FALLBACK)
                .catch(() => PROJECT_NOMINAL_FALLBACK);
        }
        return projectNominalPromise;
    }
    async function fetchJobType(jobId) {
        const m = (await fetchText('/Job/Detail/' + jobId)).match(/"JobTypeDescription":"([^"]*)"/);
        return m ? m[1] : '';
    }
    // Balanced-bracket JSON object right after `needle` (e.g. "var MInvoices = ").
    function extractObjectAfter(html, needle) {
        const at = html.indexOf(needle);
        if (at < 0) return null;
        const start = html.indexOf('{', at);
        if (start < 0) return null;
        let depth = 0, inStr = false, esc = false;
        for (let i = start; i < html.length; i++) {
            const ch = html[i];
            if (esc) { esc = false; continue; }
            if (ch === '\\') { esc = true; continue; }
            if (ch === '"') { inStr = !inStr; continue; }
            if (inStr) continue;
            if (ch === '{') depth++;
            else if (ch === '}') { depth--; if (depth === 0) { try { return JSON.parse(html.slice(start, i + 1)); } catch (e) { return null; } } }
        }
        return null;
    }
    async function readInvoiceLines(invoiceId) {
        const model = extractObjectAfter(await fetchText('/Invoice/GetLines?invoiceId=' + invoiceId), 'var MInvoices = ');
        if (!model) throw new Error('could not read the invoice lines');
        return model.Lines || [];
    }
    async function setInvoiceLineNominal(invoiceId, line, nom) {
        const html = await fetchText('/Invoice/UpdateLine?id=' + encodeURIComponent(line.Id) + '&invoiceId=' + encodeURIComponent(invoiceId));
        const token = tokenFromHtml(html) || getToken();
        const model = extractObjectAfter(html, 'var LineModel = ') || {};
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const form = doc.querySelector('#addUpdateInvoiceLineForm') || doc;
        const params = new URLSearchParams();
        const count = {};
        const push = (n, v) => { params.append(n, v == null ? '' : String(v)); count[n] = (count[n] || 0) + 1; };
        form.querySelectorAll('input[name], select[name], textarea[name]').forEach(el => {
            const n = el.name;
            if (n === '__RequestVerificationToken') return;
            if (el.tagName === 'SELECT') { count[n] = count[n] || 0; [...el.options].filter(o => o.selected).forEach(o => push(n, o.value)); return; }
            if (el.type === 'checkbox' || el.type === 'radio') { count[n] = count[n] || 0; if (el.checked) push(n, el.value || 'true'); return; }
            push(n, n === 'NominalCodeId' ? nom.Id : (el.value || ''));
        });
        if (!count.NominalCodeId) push('NominalCodeId', nom.Id);
        push('NominalCodeId_input', nom.Description);                  // Kendo combobox companion text
        if (count.TaxCodeId) push('TaxCodeId_input', model.TaxCodeDescription || '');
        // Description is a Vue <ai-text-area> (not in the raw HTML) — send it back or the line is blanked.
        if (!count.Description) push('Description', model.Description != null ? model.Description : (line.Description || ''));
        if (!count.TagIds && Array.isArray(model.TagIds)) model.TagIds.forEach(t => push('TagIds', t));
        const r = await fetch('/api/Invoice/SaveLine', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'Accept': 'application/json, text/javascript, */*; q=0.01', '__RequestVerificationToken': token },
            body: params.toString(),
        });
        const txt = await r.text().catch(() => '');
        if (!r.ok) throw new Error('SaveLine HTTP ' + r.status);
        let j = null; try { j = JSON.parse(txt); } catch (e) {}
        if (j && j.success === false) throw new Error((j.errors && j.errors.join('; ')) || j.Message || 'SaveLine refused');
    }
    // Re-codes every non-discount line not already on 202, then verifies with a fresh read.
    // Returns a short summary for the log; throws if any line didn't take.
    async function recodeProjectLines(invoiceId) {
        const nom = await getProjectNominal();
        const todo = (await readInvoiceLines(invoiceId)).filter(l => !l.IsDiscountLine && (l.NominalCode || '') !== nom.Description);
        if (!todo.length) return `all lines already ${nom.Description}`;
        const from = [...new Set(todo.map(l => l.NominalCode || 'none'))].join(', ');
        for (const line of todo) { await setInvoiceLineNominal(invoiceId, line, nom); await sleep(300); }
        const after = new Map((await readInvoiceLines(invoiceId)).map(l => [String(l.Id), l]));
        const ok = todo.filter(l => (after.get(String(l.Id)) || {}).NominalCode === nom.Description).length;
        if (ok !== todo.length) throw new Error(`only ${ok}/${todo.length} lines took ${nom.Description}`);
        return `${ok} line${ok > 1 ? 's' : ''} ${from} → ${nom.Description}`;
    }

    async function approveInvoice(invoiceId) {
        const r = await fetch('/api/Invoice/Approve/' + invoiceId, {
            method: 'POST', credentials: 'same-origin',
            headers: { 'X-Requested-With': 'XMLHttpRequest', '__RequestVerificationToken': getToken() },
        });
        const txt = await r.text();
        let json = {}; try { json = JSON.parse(txt); } catch (e) {}
        if (!r.ok || json.success === false) throw new Error('Approve failed: ' + (json.Message || (json.errors || []).join('; ') || ('HTTP ' + r.status)));
        return true;
    }

    // =======================================================================
    // JOB STATUS — capture before invoicing, put back afterwards
    // Approving an invoice flips the JOB's status to "Invoiced". We snapshot the
    // status first, then (unless Monday says the project is Complete) write it back.
    // Pattern lifted from JL Jobs/joblogic-bulk-set-category.user.js: pull the job-state
    // JSON embedded in /Job/Detail/{id}, then POST the FULL field set to
    // /api/Job/EditDetail with one field changed. A partial payload misbehaves.
    // =======================================================================
    function extractJobState(html, internalId) {
        const anchor = `"Id":${internalId}`;
        const i = html.indexOf(anchor);
        if (i < 0) throw new Error('Job state anchor not found in detail page');
        let depth = 0, start = -1;
        for (let p = i; p >= 0; p--) {
            const c = html[p];
            if (c === '}') depth++;
            else if (c === '{') { if (depth === 0) { start = p; break; } depth--; }
        }
        if (start < 0) throw new Error('Job state open brace not found');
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
        if (end < 0) throw new Error('Job state close brace not found');
        return JSON.parse(html.slice(start, end));
    }

    async function fetchJobState(jobId) {
        const html = await fetchText('/Job/Detail/' + jobId);
        return { html, job: extractJobState(html, jobId) };
    }

    // Status code → label, for logging only. Cached for the run.
    let statusLabels = null;
    async function statusLabel(code) {
        if (code == null || code === '') return '';
        if (!statusLabels) {
            statusLabels = {};
            try {
                const r = await fetch('/api/Job/GetStatusesForDropdown', { credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest', 'Accept': 'application/json' } });
                if (r.ok) ((await r.json()).AdditionalData || []).forEach(x => { statusLabels[String(x.Value)] = x.Text; });
            } catch (e) {}
        }
        return statusLabels[String(code)] || String(code);
    }

    // Write StatusId back onto a job via /api/Job/EditDetail, echoing every other field.
    async function setJobStatus(jobId, statusId, _retry = 0) {
        const { html, job } = await fetchJobState(jobId);
        const tokenMatch = html.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/);
        const csrfToken = tokenMatch ? tokenMatch[1] : tokenFromHtml(html);

        const entries = [];
        const push = (k, v) => entries.push([k, v == null ? '' : String(v)]);
        push('Id', job.Id);
        push('AssignedToUserId', job.AssignedToUserId);
        const existingTagIds = Array.isArray(job.TagIds) ? job.TagIds
            : (Array.isArray(job.Tags) ? job.Tags.map(t => t.Id || t.TagId || t) : []);
        existingTagIds.forEach((id, idx) => push(`TagIds[${idx}]`, id));
        push('TradeId', job.TradeId);
        push('IsRecuring', job.IsRecuring);
        push('JobTypeId', job.JobTypeId);
        push('StatusId', statusId); // ← the change
        push('Description', job.Description);
        push('DateLogged', job.DateLogged);
        push('AppointmentDate', job.AppointmentDate);
        push('TargetCompletionDate', job.TargetCompletionDate);
        push('DateComplete', job.DateComplete);
        push('TargetAttendanceDate', job.TargetAttendanceDate);
        push('NextContactDate', job.NextContactDate);
        const fc = job.JobFaultCode || {};
        push('JobFaultCode[ReportedFaultCodeId]',      fc.ReportedFaultCodeId);
        push('JobFaultCode[ReportedFaultCodeName]',    fc.ReportedFaultCodeName);
        push('JobFaultCode[ReportedSubFaultCodeId]',   fc.ReportedSubFaultCodeId);
        push('JobFaultCode[ReportedSubFaultCodeName]', fc.ReportedSubFaultCodeName);
        push('JobFaultCode[ActualFaultCodeId]',        fc.ActualFaultCodeId);
        push('JobFaultCode[ActualFaultCodeName]',      fc.ActualFaultCodeName);
        push('JobFaultCode[ActualSubFaultCodeId]',     fc.ActualSubFaultCodeId);
        push('JobFaultCode[ActualSubFaultCodeName]',   fc.ActualSubFaultCodeName);
        push('JobCategoryId', job.JobCategoryId);
        push('PriorityId', job.PriorityId);
        push('OrderNumber', job.OrderNumber);
        push('CustomReference', job.CustomReference);
        push('IsRequireApproval', job.IsRequireApproval);
        push('CompletionTimeSinceOnSite', job.CompletionTimeSinceOnSite);
        push('JobUserReferenceFieldValue', job.JobUserReferenceFieldValue);
        push('JobUserReferenceDropdownListValue', job.JobUserReferenceDropdownListValue);
        push('CustomerContractId', job.CustomerContractId);
        push('ProjectNumber', job.ProjectNumber);
        push('MilestoneId', job.MilestoneId);
        push('ProjectMilestoneId', job.ProjectMilestoneId);
        push('ProjectId', job.ProjectId);
        push('BaseCurrencyCode', job.BaseCurrencyCode);
        push('BaseCurrencyName', job.BaseCurrencyName);
        push('ToCurrencyCode', job.ToCurrencyCode);
        push('ToCurrencyName', job.ToCurrencyName);
        push('ConversionRate', job.ConversionRate);
        push('ExchangeRateDate', job.ExchangeRateDate);
        push('IsEnabledMultipleCurrencies', job.IsEnabledMultipleCurrencies);
        push('PreferredCurrencyId', job.PreferredCurrencyId);
        push('CustomerId', job.CustomerId);
        push('IsAssociatedCustomer', job.IsAssociatedCustomer);

        const body = entries.map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
        const headers = { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', 'Accept': 'application/json' };
        if (csrfToken) headers['__RequestVerificationToken'] = csrfToken;
        const resp = await fetch('/api/Job/EditDetail', {
            method: 'POST', credentials: 'same-origin',
            referrer: location.origin + '/Job/Detail/' + jobId, referrerPolicy: 'unsafe-url',
            headers, body,
        });
        const txt = await resp.text().catch(() => '');
        if (!resp.ok) {
            if (resp.status === 400 && _retry < 1) { await sleep(2500); return setJobStatus(jobId, statusId, _retry + 1); }
            throw new Error(`EditDetail HTTP ${resp.status}: ${txt.slice(0, 200)}`);
        }
        let json = {}; try { json = JSON.parse(txt); } catch (e) {}
        if (json.success === false) throw new Error('EditDetail success=false: ' + (json.Message || txt.slice(0, 200)));
        return true;
    }

    // Put the job's pre-invoice status back, unless Monday says the project is Complete.
    // Never throws — logs and records onto the job, like pushJobToMonday.
    async function restoreJobStatus(i) {
        let s = loadState(); if (!s) return;
        const job = s.jobs[i]; if (!job) return;
        const done = (v) => { const cur = loadState(); if (cur) { cur.jobs[i] = job; saveState(cur); renderResults(cur); } return v; };

        // Only jobs we actually invoiced had their status changed by us.
        if (job.prepStatus !== 'approved') return;
        if (String(job.statusRestore || '').indexOf('done') === 0 || job.statusRestore === 'kept (PM Stat. Complete)') return; // idempotent on resume
        // Logo jobs are finished work (no PM Stat. to consult) — leave them Invoiced.
        if (job.quote) { job.statusRestore = 'kept (logo job — left as Invoiced)'; return done(); }
        if (!job.statusBefore) { job.statusRestore = 'skipped (status not captured)'; return done(); }

        // PM Stat. decides. Prefer the value read during the Monday write-back; look it
        // up ourselves if Monday push was off or hasn't run.
        let pm = job.pmStat;
        if (pm === undefined || pm === null) {
            try {
                const hit = await mondayFindItem(formatPO(job.po), job.jobNumber);
                if (!hit) { job.statusRestore = 'skipped (no Monday item — status left as Invoiced)'; log(`    ⚠ status: no Monday item for ${formatPO(job.po)} / ${job.jobNumber} — can't read PM Stat., leaving job as Invoiced`, '#fd0'); return done(); }
                if (hit.ambiguous) { job.statusRestore = `skipped (${hit.count} Monday ${hit.by} matches)`; log(`    ⚠ status: ${hit.count} Monday items match — can't read PM Stat., leaving job as Invoiced`, '#fd0'); return done(); }
                pm = hit.pmStat;
                job.pmStat = pm;
            } catch (e) {
                job.statusRestore = 'skipped (Monday lookup failed: ' + e.message + ')';
                log(`    ⚠ status: couldn't read PM Stat. (${e.message}) — leaving job as Invoiced`, '#fd0');
                return done();
            }
        }

        if (String(pm).trim().toLowerCase() === 'complete') {
            job.statusRestore = 'kept (PM Stat. Complete)';
            log(`    status: PM Stat. is "Complete" — leaving job as Invoiced`, '#8fd');
            return done();
        }

        const was = await statusLabel(job.statusBefore);
        try {
            await setJobStatus(job.jobId, job.statusBefore);
            job.statusRestore = `done (back to ${was})`;
            log(`    status: PM Stat. is "${pm || '(blank)'}" (not Complete) — job ${job.jobNumber} put back to "${was}"`, '#0fa');
        } catch (e) {
            job.statusRestore = 'error';
            job.statusError = e.message;
            log(`    ✗ status: could not put ${job.jobNumber} back to "${was}": ${e.message}`, '#f55');
        }
        return done();
    }

    // Delete a draft invoice, exactly as the UI does: fetch its delete-confirmation
    // modal and submit that form. Used to clear away the empty £0 draft Joblogic hands
    // back for a job that has nothing left to invoice, so falling through to the next
    // job number on the row doesn't litter the account with stray drafts.
    async function deleteDraftInvoice(invoiceId) {
        const r = await fetch('/Invoice/DeleteModal?id=' + encodeURIComponent(invoiceId), {
            credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' },
        });
        if (!r.ok) throw new Error('DeleteModal HTTP ' + r.status);
        const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
        const form = doc.querySelector('form');
        if (!form || !form.getAttribute('action')) throw new Error('No delete form in modal for invoice ' + invoiceId);
        const action = form.getAttribute('action');
        const body = new URLSearchParams();
        form.querySelectorAll('input[name]').forEach(i => body.append(i.name, i.value));
        const r2 = await fetch(action, {
            method: 'POST', credentials: 'same-origin', body,
            headers: { 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
        });
        const txt = await r2.text().catch(() => '');
        if (!r2.ok) throw new Error(action + ' HTTP ' + r2.status);
        let json = {}; try { json = JSON.parse(txt); } catch (e) {}
        if (json.success === false) throw new Error(action + ' success=false: ' + (json.Message || (json.errors || []).join('; ')));
        return true;
    }

    // Draft invoices already sitting on a job, exactly as the job page's "Add invoice"
    // button reads them. Shape: AdditionalData.InvoiceDrafts[] = { Id, InvoiceNumber:"Draft",
    // DateRaised, TotalIncludingVat, GrandTotal }.
    async function fetchJobDrafts(jobId) {
        const r = await fetch('/Invoice/GetDraftInvoices?jobId=' + encodeURIComponent(jobId), {
            credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' },
        });
        if (!r.ok) throw new Error('GetDraftInvoices HTTP ' + r.status);
        const j = await r.json();
        return ((j.AdditionalData || {}).InvoiceDrafts) || [];
    }

    // A job that already carries a draft invoice can't just be invoiced again: Joblogic's
    // own UI stops and offers the draft-selection modal instead of creating, and the job's
    // costs are already claimed by that draft, so a straight /Invoice/Create comes back
    // empty. Bin the old draft first so the run gets a clean, current invoice.
    // DESTRUCTIVE — the draft's lines go with it, so every deletion is logged and flagged.
    async function clearExistingDrafts(job) {
        let drafts = [];
        try { drafts = await fetchJobDrafts(job.jobId); }
        catch (e) { log(`    \u26a0 couldn't check ${job.jobNumber} for existing drafts (${e.message}) \u2014 carrying on`, '#fd0'); return; }
        if (!drafts.length) return;
        for (const d of drafts) {
            const what = `#${d.Id} ${d.GrandTotal || d.TotalIncludingVat || ''} raised ${d.DateRaised || '?'}`.replace(/\s+/g, ' ').trim();
            try {
                await deleteDraftInvoice(d.Id);
                (job.replacedDrafts = job.replacedDrafts || []).push(what);
                log(`    deleted existing draft ${what} \u2014 creating a fresh invoice`, '#fd0');
            } catch (e) {
                (job.strayDrafts = job.strayDrafts || []).push(d.Id);
                log(`    \u26a0 could not delete existing draft ${what}: ${e.message} \u2014 delete it manually, this job may invoice as \u00a30`, '#f80');
            }
            await sleep(DELAY);
        }
    }

    // One tab of the SearchInvoice API for a job.
    // SelectedTab is an ENUM, not a name: 0 = approved, 1 = drafts. The old
    // 'ALL_INVOICES' string never bound and silently fell back to 0, so the draft
    // this script had just created was invisible to it.
    // A Project job bills as a "Schedule Of Rates" invoice, not a Standard one, so
    // includeSORInvoices must be on — with it off this returned nothing whatsoever
    // for a PROJ job (verified live: 002897 on PROJ0002789 is Type "Schedule Of Rates").
    // Fields confirmed on live data: TotalExcludingVatDecimal, OrderNumber, IsDraft.
    const INV_TAB_APPROVED = '0';
    const INV_TAB_DRAFT = '1';
    async function searchInvoiceTab(jobId, tab) {
        const payload = {
            ProjectId: '', IsProjectInvoicesPage: 'false', RequireSummary: 'false',
            searchTerm: '', JobId: String(jobId || ''), PPMContractId: '', HireContractId: '',
            CustomerId: '', SiteId: '', PageSize: '25', PageIndex: '1', OrderBy: '0',
            startDate: '', endDate: '', paymentDueStartDate: '', paymentDueEndDate: '',
            SelectedTab: tab, TagIds: '', excludeTagIds: '', batchIds: '',
            InvoicePaymentStatusIds: '', EmailStatusIds: '',
            includeStandardInvoices: 'true', includePPMInvoices: 'false', includeSORInvoices: 'true',
            includeCGroupInvoices: 'true', includeRelatedJobInvoices: 'false',
            includeHireInvoices: 'false', includeProjectInvoices: 'true',
        };
        const fd = new FormData();
        Object.entries(payload).forEach(([k, v]) => fd.append(k, v));
        const r = await fetch('/api/Invoice/SearchInvoice', {
            method: 'POST', credentials: 'same-origin', body: fd,
            headers: { 'X-Requested-With': 'XMLHttpRequest', '__RequestVerificationToken': getToken() },
        });
        if (!r.ok) throw new Error('SearchInvoice HTTP ' + r.status);
        const j = await r.json();
        return ((j.AdditionalData || {}).Invoices) || [];
    }

    // Every invoice on the job, approved AND draft, deduped by Id.
    async function searchJobInvoices(jobId) {
        const [approved, drafts] = await Promise.all([
            searchInvoiceTab(jobId, INV_TAB_APPROVED),
            searchInvoiceTab(jobId, INV_TAB_DRAFT),
        ]);
        const seen = {};
        return approved.concat(drafts).filter(x => {
            const k = String(x.Id);
            if (seen[k]) return false;
            seen[k] = true;
            return true;
        });
    }

    // The ex-VAT total of ONE specific invoice — no fallback to other invoices on the job.
    // Returns null if that invoice isn't in the list yet. Used to spot the empty draft.
    async function draftNet(jobId, invoiceId) {
        const inv = (await searchJobInvoices(jobId)).find(x => String(x.Id) === String(invoiceId));
        if (!inv) return null;
        const n = Number(inv.TotalExcludingVatDecimal);
        return isNaN(n) ? null : n;
    }

    // Invoice net (ex-VAT total) + Customer Order Number for the job.
    async function fetchInvoiceInfo(jobId, invoiceId) {
        const invs = await searchJobInvoices(jobId);
        if (!invs.length) return { net: null, orderNumber: '' };
        // Pick the source invoice: normally the one we just created (has lines); if that's
        // empty/£0 (already-invoiced job), fall back to the job's largest-net invoice — the
        // real prior one — and read BOTH its net and its Customer Order Number from there.
        const exact = invs.find(x => String(x.Id) === String(invoiceId));
        let chosen = (exact && Number(exact.TotalExcludingVatDecimal) > 0) ? exact : null;
        if (!chosen) {
            // Approved invoices only — a draft is not "the real prior invoice".
            const real = invs.filter(x => !x.IsDraft);
            if (real.length) {
                const top = real.reduce((b, x) => ((Number(x.TotalExcludingVatDecimal) || 0) > (Number(b.TotalExcludingVatDecimal) || 0) ? x : b), real[0]);
                chosen = (Number(top.TotalExcludingVatDecimal) || 0) > 0 ? top : (exact || top);
            } else {
                chosen = exact || invs[0];
            }
        }
        const net = chosen ? Number(chosen.TotalExcludingVatDecimal) : NaN;
        return { net: isNaN(net) ? null : net, orderNumber: (chosen && chosen.OrderNumber) || (exact && exact.OrderNumber) || '' };
    }

    // =======================================================================
    // MONDAY WRITE-BACK — find the project item, set Finance Stat + Price Est.
    // Calls go through GM_xmlhttpRequest (api.monday.com blocks page-origin CORS).
    // =======================================================================
    function mondayApi(query, variables) {
        return new Promise((resolve, reject) => {
            const tok = mondayToken();
            if (!tok) { reject(new Error('No Monday token set')); return; }
            GM_xmlhttpRequest({
                method: 'POST', url: 'https://api.monday.com/v2',
                headers: { 'Content-Type': 'application/json', 'Authorization': tok, 'API-Version': '2024-01' },
                data: JSON.stringify({ query, variables: variables || {} }),
                timeout: 20000,
                onload: (resp) => {
                    let j = null; try { j = JSON.parse(resp.responseText); } catch (e) { reject(new Error('Monday parse error (HTTP ' + resp.status + ')')); return; }
                    if (j.errors && j.errors.length) { reject(new Error(j.errors.map(e => e.message).join('; '))); return; }
                    resolve(j.data);
                },
                onerror: () => reject(new Error('Monday network error')),
                ontimeout: () => reject(new Error('Monday timeout')),
            });
        });
    }
    // Look up the board item by exact PO, then fall back to exact Job Ref.
    async function mondayFindItem(po, jobRef) {
        async function byColumn(colId, value) {
            if (!value) return [];
            const q = `query { items_page_by_column_values(limit: 10, board_id: ${MONDAY_BOARD}, columns: [{column_id: "${colId}", column_values: ${JSON.stringify([String(value)])}}]) { items { id name column_values(ids: ["${MB_PMSTAT}", "${MB_CLIENT}", "${MB_FINANCE}", "${MB_PRICE}", "${MB_PO}"]) { id text } } } }`;
            const d = await mondayApi(q, {});
            return ((d.items_page_by_column_values || {}).items) || [];
        }
        const col = (item, id) => (((item.column_values || []).find(c => c.id === id) || {}).text || '').trim();
        let items = await byColumn(MB_PO, po);
        let by = 'PO';
        if (!items.length) { items = await byColumn(MB_JOBREF, jobRef); by = 'JobRef'; }
        if (!items.length) return null;
        const before = {}; [MB_FINANCE, MB_PRICE, MB_PO].forEach(id => { before[id] = col(items[0], id); });
        return { id: items[0].id, name: items[0].name, pmStat: col(items[0], MB_PMSTAT), clients: items.map(it => col(it, MB_CLIENT)), before, by, ambiguous: items.length > 1, count: items.length };
    }
    // Monday "Client" → who pays. "YES" is the board's old label for WeWork-paid.
    function payerFromClient(client) {
        const c = String(client || '').trim().toLowerCase();
        if (c === 'wework' || c === 'yes') return 'WW Paid';
        if (c === 'member') return 'Member Paid';
        return '';
    }
    // Resolve the row's payer from Monday once (cached on the job). Never throws — on no
    // match / mixed matches / unset Client the Reference is built without a payer.
    // LOGOS: every item on the logos board carrying this UP Ref Number.
    async function logoFindItems(quote) {
        const q = `query { items_page_by_column_values(limit: 200, board_id: ${LOGO_BOARD}, columns: [{column_id: "${LB_UPREF}", column_values: ${JSON.stringify([String(quote).toUpperCase()])}}]) { items { id name group { id title } column_values(ids: ["${LB_FIN}", "${LB_PO}", "${LB_PAYER}"]) { id text } } } }`;
        const d = await mondayApi(q, {});
        const col = (item, id) => (((item.column_values || []).find(c => c.id === id) || {}).text || '').trim();
        return (((d.items_page_by_column_values || {}).items) || []).map(it => ({
            id: it.id, name: it.name, group: (it.group || {}).title || '', groupId: (it.group || {}).id || '',
            fin: col(it, LB_FIN), po: col(it, LB_PO), payer: col(it, LB_PAYER),
        }));
    }
    function payerFromLogo(v) {
        const c = String(v || '').trim().toLowerCase();
        if (c === 'wework paid') return 'WW Paid';
        if (c === 'member paid') return 'Member Paid';
        return '';
    }
    async function resolvePayer(job) {
        if (job.payerChecked) return;
        if (!mondayToken()) { job.payerChecked = true; job.payer = ''; log(`    ⚠ payer: no Monday token set — Reference built without WW/Member Paid`, '#fd0'); return; }
        if (job.quote) {
            try {
                const items = await logoFindItems(job.quote);
                job.payerChecked = true;
                if (!items.length) { job.payer = ''; log(`    ⚠ payer: no logo items with UP Ref ${job.quote} — Reference built without WW/Member Paid`, '#fd0'); return; }
                const payers = [...new Set(items.map(it => payerFromLogo(it.payer)))];
                if (payers.length === 1 && payers[0]) { job.payer = payers[0]; log(`    payer: ${job.payer} (${items.length} logo item(s) on ${job.quote})`, '#8fd'); }
                else { job.payer = ''; log(`    ⚠ payer: logo items on ${job.quote} are ${[...new Set(items.map(it => it.payer || 'blank'))].join(' + ')} — Reference built without WW/Member Paid, add it manually`, '#f80'); }
            } catch (e) { log(`    ⚠ payer: logos lookup failed (${e.message}) — Reference built without WW/Member Paid`, '#fd0'); }
            return;
        }
        try {
            const hit = await mondayFindItem(formatPO(job.po), job.jobNumber);
            if (!hit) { log(`    ⓘ payer: no Monday item for ${formatPO(job.po)} / ${job.jobNumber}`, '#fd0'); return; }
            job.payerChecked = true;
            const payers = [...new Set(hit.clients.map(payerFromClient))];
            if (payers.length === 1 && payers[0]) {
                job.payer = payers[0];
                log(`    payer: ${job.payer} (Monday Client "${hit.clients[0]}"${hit.ambiguous ? `, ${hit.count} ${hit.by} matches agree` : ''})`, '#8fd');
            } else {
                job.payer = '';
                log(`    ⚠ payer: Monday Client is ${hit.clients.map(c => `"${c || 'blank'}"`).join(', ')} — Reference built without WW/Member Paid, add it manually`, '#f80');
            }
        } catch (e) {
            log(`    ⚠ payer: Monday lookup failed (${e.message}) — Reference built without WW/Member Paid`, '#fd0');
        }
    }
    async function mondaySetInvoiced(itemId, netAmount, poNumber) {
        const cv = {}; cv[MB_FINANCE] = { label: 'Invoiced' };
        if (netAmount != null && !isNaN(netAmount)) cv[MB_PRICE] = String(netAmount);
        if (poNumber) cv[MB_PO] = String(poNumber);
        mondaySetInvoiced.lastValues = cv;
        const q = `mutation { change_multiple_column_values(board_id: ${MONDAY_BOARD}, item_id: ${itemId}, column_values: ${JSON.stringify(JSON.stringify(cv))}) { id } }`;
        return mondayApi(q, {});
    }

    // LOGOS write-back: every item on the quote → Financial Status "Invoiced", PO Number ←
    // Customer Order No, and moved to the "Invoiced" group. Never throws.
    async function pushLogoItems(job) {
        const jobRef = `${job.jobNumber} / ${job.quote}`;
        try {
            const items = await logoFindItems(job.quote);
            if (!items.length) throw new Error(`no logo items with UP Ref ${job.quote}`);
            let orderNo = job.orderNumber || '';
            if (!orderNo) { try { const info = await fetchInvoiceInfo(job.jobId, job.invoiceId); orderNo = info.orderNumber; job.orderNumber = orderNo; if (job.net == null) job.net = info.net; } catch (e) {} }
            const poForMonday = String(orderNo || '').trim() || String(job.po || '').trim();
            let ok = 0; const errs = [];
            for (const it of items) {
                try {
                    const cv = {}; cv[LB_FIN] = { label: 'Invoiced' }; if (poForMonday) cv[LB_PO] = poForMonday;
                    await mondayApi(`mutation { change_multiple_column_values(board_id: ${LOGO_BOARD}, item_id: ${it.id}, column_values: ${JSON.stringify(JSON.stringify(cv))}) { id } }`, {});
                    if (it.groupId !== LB_INVOICED_GROUP) await mondayApi(`mutation { move_item_to_group(item_id: ${it.id}, group_id: "${LB_INVOICED_GROUP}") { id } }`, {});
                    ok++;
                } catch (e) { errs.push(`${it.name}: ${e.message}`); }
                await sleep(200);
            }
            if (errs.length) { job.mondayStatus = 'error'; job.mondayError = `${ok}/${items.length} logo items updated; ` + errs.join('; '); log(`    ✗ Monday logos: ${job.mondayError}`, '#f55'); }
            else { job.mondayStatus = `done (${ok} logo item${ok === 1 ? '' : 's'})`; log(`    Monday logos: ${ok} item(s) on ${job.quote} → Invoiced${poForMonday ? `, PO "${poForMonday}"` : ''}, moved to Invoiced`, '#0fa'); }
        } catch (e) {
            job.mondayStatus = 'error'; job.mondayError = e.message;
            log(`    ✗ Monday logos: ${e.message}`, '#f55');
        }
    }

    // Push one finished job to Monday. Never throws — logs and records status on the job.
    async function pushJobToMonday(i) {
        let s = loadState(); if (!s) return;
        const job = s.jobs[i]; if (!job) return;
        if (!s.pushMonday) { job.mondayStatus = 'off'; }
        else if (String(job.mondayStatus).indexOf('done') === 0) { /* already pushed — resume-safe */ return; }
        else if (job.prepStatus !== 'approved' && job.prepStatus !== 'already-invoiced') { job.mondayStatus = 'skipped (not approved)'; }
        else if (job.quote) { await pushLogoItems(job); }
        else {
            const po = formatPO(job.po);
            const jobRef = `${job.jobNumber}${po ? ' / ' + po : ''}`;
            let hit = null;
            try {
                hit = await mondayFindItem(po, job.jobNumber);
                if (!hit) throw new Error(`no Monday item for ${po} / ${job.jobNumber}`);
                if (!hit.ambiguous) job.pmStat = hit.pmStat; // read by restoreJobStatus()
                if (hit.ambiguous) {
                    // Multiple board items match → don't guess. Skip and flag for manual handling.
                    job.mondayStatus = `skipped (⚠ ${hit.count} ${hit.by} matches — update manually)`;
                    log(`    ⚠ Monday: ${hit.count} items match ${hit.by} "${hit.by === 'PO' ? po : job.jobNumber}" — SKIPPED, update manually`, '#fd0');
                } else {
                    // Make sure we have the net + the invoice's Customer Order Number.
                    let net = (job.net != null) ? job.net : null;
                    let orderNo = job.orderNumber || '';
                    if (net == null || !orderNo) {
                        try { const info = await fetchInvoiceInfo(job.jobId, job.invoiceId); if (net == null) { net = info.net; job.net = net; } if (!orderNo) { orderNo = info.orderNumber; job.orderNumber = orderNo; } } catch (e) {}
                    }
                    // Write the Customer Order Number verbatim (whatever it contains); fall back to the pasted PO only if it's blank.
                    const poForMonday = String(orderNo || '').trim() || String(job.po || '').trim();
                    await mondaySetInvoiced(hit.id, net, poForMonday);
                    job.mondayItemId = hit.id;
                    job.mondayStatus = `done (by ${hit.by})`;
                    log(`    Monday: "${hit.name}" → Invoiced${net != null ? `, Price Est. £${net}` : ' (net not found)'}${poForMonday ? `, PO "${poForMonday}"` : ''}`, '#0fa');
                }
            } catch (e) {
                job.mondayStatus = 'error';
                job.mondayError = e.message;
                log(`    ✗ Monday: ${e.message}`, '#f55');
            }
        }
        const cur = loadState(); if (cur) { cur.jobs[i] = job; saveState(cur); renderResults(cur); }
    }

    // =======================================================================
    // PREP PHASE — create + set order number + approve, all via API (no nav)
    // =======================================================================
    function parseRows(text) {
        const rows = [];
        text.split(/\r?\n/).forEach(line => {
            const t = line.trim();
            if (!t) return;
            // Split Job | PO on TAB / pipe / 2+ spaces only — NOT on single commas, because a
            // job cell can hold several comma-separated job numbers ("PROJ0002205, PROJ0002049").
            // (Splitting on comma used to read the 2nd job number as the PO.)
            const parts = t.split(/\t|\s*\|\s*|\s{2,}/).map(x => x.trim()).filter(Boolean);
            // A cell can hold several comma-separated job numbers. Keep them ALL, in order:
            // prepOne() invoices the first one that actually has something to invoice, and
            // falls through to the next when a job is already invoiced or has no costs.
            // Skip header/label/blank rows — every real Joblogic job number contains a
            // digit, so "Job Number", "PO Number", etc. are dropped automatically.
            // (Without this, "Job Number" fuzzy-matches a random job via SearchJsonData.)
            const jobNumbers = (parts[0] || '').split(',').map(x => x.trim()).filter(x => /\d/.test(x));
            if (!jobNumbers.length) return;
            const jobNumber = jobNumbers[0];
            if (parts.length < 2) { rows.push({ jobNumber, jobNumbers, po: '', bad: true }); return; }
            // Optional 3rd column = UP quote number → logos row (see LOGO_BOARD).
            const quote = (parts[2] && QUOTE_RE.test(parts[2])) ? parts[2].toUpperCase() : '';
            rows.push({ jobNumber, jobNumbers, po: parts[1], quote });
        });
        return rows;
    }

    // A create/approve failure that means "there is nothing left to invoice on THIS job"
    // (already invoiced, or no costs). Deliberately narrow: it must NOT match incidental
    // "... not found" plumbing errors, because a match here authorises deleting the draft.
    const NOTHING_TO_INVOICE = /no lines|nothing to invoice|no cost|no uninvoiced|nothing to approve/i;
    // A bad/unknown job number also falls through to the next one on the row, but never
    // reaches the create step, so it can't put a draft at risk.
    const JOB_NOT_FOUND = /^Job not found/i;
    const canTryNextJob = (msg) => NOTHING_TO_INVOICE.test(msg) || JOB_NOT_FOUND.test(msg);

    // Create + set order number + approve a single job (all headless). Resume-safe:
    // won't re-create or re-approve if that was already done for this job.
    // Returns 'approved' | 'already-invoiced' | 'error' | 'stopped'.
    async function prepOne(i) {
        let s = loadState();
        if (!s || !s.running) return 'stopped';
        const job = s.jobs[i];
        const cands = (job.jobNumbers && job.jobNumbers.length) ? job.jobNumbers.slice() : [job.jobNumber];
        setProgress(`Job ${i + 1}/${s.jobs.length}: ${cands.join(', ')} — creating & approving`);
        try {
            if (job.bad) throw new Error('Row needs Job number AND PO');
            // Walk the row's job numbers in order until one actually produces an APPROVED
            // invoice. A job with nothing left to invoice doesn't fail at create — Joblogic
            // hands back an empty £0 draft and only refuses at approve — so the whole
            // create → order-number → approve sequence lives inside the loop, and we bin
            // the empty draft before moving on to the next job number.
            if (job.prepStatus !== 'approved') {
                if (cands.length > 1) log(`[${i + 1}] ${cands.length} job numbers on this row — will use the first one with something to invoice: ${cands.join(', ')}`, '#0af');
                // Resume: if we already resolved one of these, carry on from that one.
                let startAt = job.jobId ? Math.max(0, cands.findIndex(c => String(c).toLowerCase() === String(job.jobNumber).toLowerCase())) : 0;
                for (let c = startAt; c < cands.length; c++) {
                    const cand = cands[c];
                    const isLast = c === cands.length - 1;
                    try {
                        if (!(c === startAt && job.jobId)) {
                            const info = await resolveJob(cand);
                            job.jobId = info.jobId;
                            job.jobNumber = info.jobNumber;
                            job.siteName = info.siteName;
                            job.jobType = info.jobType;
                            job.jlStatus = info.status;
                            job.customerName = info.customerName;
                            job.customerId = info.customerId;
                        }
                        // Logo rows: a job already "Invoiced" in JL has nothing to bill — skip
                        // straight to the Monday move instead of creating + deleting an empty draft.
                        if (job.quote && !job.invoiceId && String(job.jlStatus || '').trim().toLowerCase() === 'invoiced') {
                            throw new Error('no lines to invoice (job already Invoiced in JL)');
                        }
                        job.siteId = siteIdFrom(job.siteName);
                        // The payer suffix is a WeWork concept — don't go to Monday for it otherwise.
                        if (isWeWork(job.customerName)) await resolvePayer(job); else job.payer = '';
                        job.reference = buildReference(job.po, job.siteId, job.payer, job);
                        log(`[${i + 1}] ${job.jobNumber} → ${job.customerName || '(no customer)'} @ "${job.siteName}" | ${job.reference}`, '#0af');
                        await sleep(DELAY);
                        if (!job.invoiceId) {
                            if (s.replaceDrafts) await clearExistingDrafts(job);
                            job.invoiceId = await createInvoice(job.jobId);
                            log(`    created invoice #${job.invoiceId}`, '#8fd');
                            await sleep(DELAY);
                        }
                        // Catch the empty draft BEFORE writing to it / approving it, so we
                        // don't depend solely on the wording of the approve error.
                        const net0 = await draftNet(job.jobId, job.invoiceId);
                        if (net0 === 0) throw new Error('no lines to invoice (draft came back £0)');
                        await setOrderNumber(job.invoiceId, job.reference);
                        log(`    order number set`, '#8fd');
                        await sleep(DELAY);
                        // Project jobs: re-code the draft's lines to 202 - Projects Income before
                        // approving. Never blocks the run — an approved invoice's nominal code can
                        // still be edited — but a failure is flagged for a manual fix.
                        job.nominalError = '';
                        try {
                            if (!job.jobType) job.jobType = await fetchJobType(job.jobId);
                            if (job.jobType === PROJECT_JOB_TYPE) {
                                log(`    nominal: ${await recodeProjectLines(job.invoiceId)}`, '#8fd');
                            } else {
                                log(`    nominal: job type is "${job.jobType || 'unknown'}", not Project — lines left as they are`, '#fd0');
                            }
                        } catch (x) {
                            job.nominalError = x.message;
                            log(`    ⚠ nominal: ${x.message} — set the lines to 202 - Projects Income manually`, '#f80');
                        }
                        await sleep(DELAY);
                        // Snapshot the job's status BEFORE approving — approving flips it to
                        // "Invoiced", and restoreJobStatus() puts this back afterwards unless
                        // Monday's PM Stat. says the project is Complete.
                        try {
                            const st = (await fetchJobState(job.jobId)).job;
                            job.statusBefore = (st.StatusId == null ? '' : String(st.StatusId));
                            job.statusBeforeName = await statusLabel(job.statusBefore);
                            log(`    status before invoicing: "${job.statusBeforeName}"`, '#8fd');
                        } catch (x) { log(`    ⚠ could not read current job status (${x.message}) — status won't be put back`, '#fd0'); }
                        await approveInvoice(job.invoiceId);
                        break;
                    } catch (e) {
                        if (!canTryNextJob(e.message)) throw e;
                        // Nothing to invoice on this job number. Bin the empty draft (if one
                        // got created) so it can't be approved or emailed later by mistake.
                        // Re-check the total first and NEVER delete an invoice that has value —
                        // if it isn't provably empty, leave it and flag it for a manual look.
                        if (job.invoiceId) {
                            let n = null;
                            try { n = await draftNet(job.jobId, job.invoiceId); } catch (x) {}
                            if (n === 0 || n === null) {
                                try { await deleteDraftInvoice(job.invoiceId); log(`    deleted empty draft #${job.invoiceId}`, '#fd0'); }
                                catch (x) { log(`    ⚠ could not delete empty draft #${job.invoiceId}: ${x.message} — delete it manually`, '#f80'); (job.strayDrafts = job.strayDrafts || []).push(job.invoiceId); }
                            } else {
                                log(`    ⚠ draft #${job.invoiceId} is £${n}, NOT empty — left in place, check it manually`, '#f80');
                                (job.strayDrafts = job.strayDrafts || []).push(job.invoiceId);
                            }
                            job.invoiceId = null;
                        }
                        (job.skipped = job.skipped || []).push(`${cand}: ${e.message}`);
                        if (isLast) throw new Error('no lines to invoice on any job number on this row (' + cands.join(', ') + ')');
                        log(`    ⓘ ${cand}: ${e.message} — trying next job number "${cands[c + 1]}"`, '#fd0');
                        job.jobId = null;
                        await sleep(DELAY);
                    }
                }
            }
            job.invoiceNumber = await fetchInvoiceNumber(job.invoiceId); // number is assigned on approve
            job.prepStatus = 'approved';
            job.emailStatus = 'pending';
            log(`    ✓ approved${job.invoiceNumber ? ` — invoice ${job.invoiceNumber}` : ''}`, '#0fa');
            try { const info = await fetchInvoiceInfo(job.jobId, job.invoiceId); job.net = info.net; job.orderNumber = info.orderNumber; if (job.net != null) log(`    net (ex VAT) £${job.net}`, '#8fd'); }
            catch (e) { log(`    (net/order-number lookup failed: ${e.message})`, '#fd0'); }
        } catch (e) {
            if (/no lines/i.test(e.message)) {
                // Nothing left to invoice on ANY job number on the row = it was all invoiced
                // earlier. Skip the email (nothing to send) but still flip Monday, pulling the
                // net from the real prior invoice. Report against the row's FIRST job number,
                // which is the primary one on the sheet.
                if (String(job.jobNumber).toLowerCase() !== String(cands[0]).toLowerCase()) {
                    log(`    ⓘ nothing to invoice on any of ${cands.join(', ')} — reporting against ${cands[0]}`, '#fd0');
                    try { const first = await resolveJob(cands[0]); job.jobId = first.jobId; job.jobNumber = first.jobNumber; job.siteName = first.siteName; job.customerName = first.customerName; job.customerId = first.customerId; job.siteId = siteIdFrom(job.siteName); job.reference = buildReference(job.po, job.siteId, job.payer, job); } catch (x) {}
                }
                job.prepStatus = 'already-invoiced';
                job.emailStatus = 'skipped';
                try { const info = await fetchInvoiceInfo(job.jobId, job.invoiceId); job.net = info.net; job.orderNumber = info.orderNumber; } catch (x) {}
                log(`    ⓘ already invoiced (no new lines) — skipping email, still updating Monday${job.net != null ? ` (net £${job.net})` : ''}`, '#fd0');
            } else {
                job.prepStatus = 'error';
                job.error = e.message;
                log(`    ✗ ${job.jobNumber}: ${e.message}`, '#f55');
            }
        }
        // Persist onto the LATEST state (preserves the running flag if Stop was pressed
        // mid-job) so a Stop can't be clobbered back to true.
        const latest = loadState();
        if (!latest) return 'stopped';
        latest.jobs[i] = job;
        saveState(latest);
        renderResults(latest);
        if (!latest.running) return 'stopped';
        return job.prepStatus;
    }

    // =======================================================================
    // EMAIL PHASE — drive the real Share→Email modal on each invoice page
    // =======================================================================
    function waitFor(fn, timeout = 12000, interval = 200) {
        return new Promise((resolve, reject) => {
            const t0 = Date.now();
            (function poll() {
                let v; try { v = fn(); } catch (e) { v = null; }
                if (v) return resolve(v);
                if (Date.now() - t0 > timeout) return reject(new Error('timeout waiting for element'));
                setTimeout(poll, interval);
            })();
        });
    }

    function nativeSet(el, value) {
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        setter.call(el, value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
    }

    // Open the invoice email composer. Returns when the modal + recipient box exist.
    async function openEmailModal(invoiceId) {
        // Prefer the page's own handler; fall back to clicking the menu item.
        // (Sandbox: JL's handler is on the page window, i.e. pageWin/unsafeWindow.)
        if (typeof pageWin.onClickShareEmail === 'function') {
            pageWin.onClickShareEmail('/Invoice/Email/' + invoiceId);
        } else {
            const btn = document.getElementById('emailButton') ||
                [...document.querySelectorAll('a,button')].find(b => /^\s*Email\s*$/.test((b.innerText || '').trim()));
            if (!btn) throw new Error('Email button not found');
            btn.click();
        }
        return waitFor(() => {
            const modal = document.getElementById('emailInvoice_modal');
            if (!modal) return null;
            const box = modal.querySelector('#EmailAddressDropdown') || modal.querySelector('.email-dropdownlist');
            const send = document.getElementById('sendEmailButton');
            return (box && send) ? { modal, box, send } : null;
        });
    }

    // Replace the recipient tokens in the vue-select with our fixed list.
    // The recipient box is a Vue-2 vue-select (taggable, multiple) whose value is a
    // plain array of email strings; the page keeps #EmailAddress + #validEmailAddress
    // in sync off that array. Driving the component's own updateValue() is far more
    // reliable than simulating typing (which loses items to Vue's async reactivity).
    // The composer loads its DEFAULT recipient asynchronously after the modal opens,
    // and that late load clobbers whatever we set — so we (a) wait for the default to
    // arrive first, then (b) apply our list and re-apply if it gets reset again.
    // Re-query the live recipient box every time — the modal (jlSwitchModalContent)
    // swaps its content after opening, so a box captured early becomes a detached
    // node whose __vue__ is an orphaned component (updateValue on it does nothing).
    // Target the RECIPIENT box specifically. The modal has two vue-selects — the
    // Email Template dropdown comes first in the DOM, so a combined selector would
    // grab that by mistake. The recipient box is #EmailAddressDropdown/.email-dropdownlist.
    function liveBox() {
        const modal = document.getElementById('emailInvoice_modal') || document;
        return modal.querySelector('#EmailAddressDropdown') || modal.querySelector('.email-dropdownlist');
    }
    async function setRecipients(emails) {
        const tokensNow = () => { const b = liveBox(); return b ? [...b.querySelectorAll('.vs__selected')].map(t => t.innerText.replace(/\s*×\s*$/, '').trim()).filter(Boolean) : []; };
        const allSet = () => { const p = tokensNow().map(x => x.toLowerCase()); return p.length === emails.length && emails.every(e => p.includes(e.toLowerCase())); };

        // 1. Wait for the composer to finish loading its default recipient(s).
        for (let i = 0; i < 24 && tokensNow().length === 0; i++) await sleep(150); // up to ~3.6s
        await sleep(700); // let any late re-init settle

        // 2. Apply our list; retry (re-querying the live box each time) because a late
        //    re-init can overwrite it or replace the whole component.
        for (let attempt = 0; attempt < 8; attempt++) {
            const box = liveBox();
            const comp = box && box.__vue__; // main-world component; DOM-typing fallback below if unreachable
            if (comp && typeof comp.updateValue === 'function') {
                comp.updateValue(emails.slice());
            } else if (box) {
                // Fallback: type each email into the search box + Enter, one at a time.
                const search = box.querySelector('input.vs__search, input[type="search"], input');
                box.querySelectorAll('.vs__deselect').forEach(x => x.click());
                await sleep(150);
                for (const email of emails) {
                    if (!search) break;
                    search.focus();
                    nativeSet(search, email);
                    await sleep(150);
                    ['keydown', 'keypress', 'keyup'].forEach(type =>
                        search.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true })));
                    await sleep(200);
                }
                const hidden = document.getElementById('EmailAddress');
                if (hidden) nativeSet(hidden, emails.join(','));
                const valid = document.getElementById('validEmailAddress');
                if (valid) nativeSet(valid, 'true');
            }
            await sleep(600);
            if (allSet()) break;
        }
        return tokensNow();
    }

    // Compose (and, if auto-send, send) the email for one job. Assumes we are on that
    // invoice's detail page.
    async function emailOne(i) {
        const job = loadState().jobs[i];
        // We're on the invoice page now — the title is the authoritative invoice number.
        if (!job.invoiceNumber) {
            const num = invoiceNumberFromTitle(document.title);
            if (num) { const cur = loadState(); cur.jobs[i].invoiceNumber = num; saveState(cur); renderResults(cur); job.invoiceNumber = num; }
        }
        try {
            log(`Email ${i + 1}: ${job.jobNumber} (invoice ${job.invoiceNumber || '#' + job.invoiceId})`, '#0af');
            await openEmailModal(job.invoiceId);
            const rcp = await recipientsFor(job);
            if (rcp.missing) {
                job.recipientNote = 'no email on customer record';
                log(`    ⚠ no default email on customer "${job.customerName}" — only ${AR_RECIPIENT} filled in, ADD THE CUSTOMER BEFORE SENDING`, '#f80');
            } else {
                log(`    recipients (${rcp.why}): ${rcp.list.join(', ')}`, '#8fd');
            }
            { const cur = loadState(); if (cur) { cur.jobs[i].recipients = rcp.list; cur.jobs[i].recipientNote = job.recipientNote || ''; saveState(cur); } }
            const tokens = await setRecipients(rcp.list);
            const missing = rcp.list.filter(r => !tokens.some(t => t.toLowerCase() === r.toLowerCase()));
            if (missing.length) log(`    ⚠ recipients not auto-added: ${missing.join(', ')} — add them before sending`, '#fd0');
            else log(`    recipients set: ${tokens.length}`, '#8fd');

            const s = loadState();
            if (s.autoSend && !missing.length) {
                const send = document.getElementById('sendEmailButton'); // re-query live
                if (send) send.click();
                await waitFor(() => !document.getElementById('emailInvoice_modal') || document.getElementById('emailInvoice_modal').offsetParent === null, 15000).catch(() => {});
                const cur = loadState(); cur.jobs[i].emailStatus = 'sent'; cur.jobs[i].sentAt = nowStamp();
                saveState(cur); renderResults(cur);
                log(`    ✓ sent`, '#0fa');
                await advanceJob(); // → Monday push, then prep + navigate to the next job
            } else {
                const cur = loadState(); cur.jobs[i].emailStatus = 'composed';
                saveState(cur); renderResults(cur);
                setProgress(`Review invoice #${job.invoiceId}, click Send, then press "Sent → Next ▶".`);
                showNextButton(true);
            }
        } catch (e) {
            const cur = loadState(); cur.jobs[i].emailStatus = 'error';
            cur.jobs[i].error = (cur.jobs[i].error ? cur.jobs[i].error + ' | ' : '') + 'Email: ' + e.message;
            saveState(cur); renderResults(cur);
            log(`    ✗ email: ${e.message}`, '#f55');
            setProgress(`Email failed for #${job.invoiceId}. Send manually if needed, then press "Sent → Next ▶".`);
            showNextButton(true);
        }
    }

    // The one sequential driver: for the current job, prep it (headless), then navigate
    // to its invoice and email it, then advance. Re-entered on every page load via boot().
    async function drive() {
        while (true) {
            let s = loadState();
            if (!s || !s.running) return;
            if (s.idx >= s.jobs.length) { finishRun(s); return; }
            let job = s.jobs[s.idx];

            // 1. Ensure this job is created + approved (headless, runs on any JL page).
            if (job.prepStatus !== 'approved' && job.prepStatus !== 'error' && job.prepStatus !== 'already-invoiced') {
                const st = await prepOne(s.idx);
                if (st === 'stopped') { setProgress(`Stopped at job ${loadState().idx + 1}.`); return; }
                s = loadState();
                if (!s || !s.running) return;
                job = s.jobs[s.idx];
            }

            // 2. If we can't/shouldn't email this job, move to the next one.
            if (job.prepStatus === 'error' || job.prepStatus === 'already-invoiced' || s.skipEmail || job.emailStatus === 'sent') {
                // Already-invoiced jobs, and skip-email mode, still update Monday (guarded).
                if (job.prepStatus === 'already-invoiced' || (s.skipEmail && job.prepStatus === 'approved')) { await pushJobToMonday(s.idx); await restoreJobStatus(s.idx); }
                const cur = loadState(); cur.idx += 1; saveState(cur);
                continue;
            }

            // 2b. Already composed and waiting for you (dry-run) — go fully hands-off.
            // Don't re-open/re-fill on reloads or when you click around (e.g. previewing
            // the template PDF). You proceed only via the "Sent → Next ▶" button.
            if (!s.autoSend && job.emailStatus === 'composed') {
                setProgress(`Waiting: review invoice ${job.invoiceNumber || '#' + job.invoiceId}, Send it, then press "Sent → Next ▶". (Use "Re-fill emails" if the recipients got cleared.)`);
                showNextButton(true);
                return;
            }

            // 3. Emailing needs the invoice detail page. Navigate there if not already.
            const m = location.pathname.match(/\/Invoice\/Detail\/(\d+)/);
            if (!m || m[1] !== String(job.invoiceId)) {
                setProgress(`Job ${s.idx + 1}/${s.jobs.length}: opening invoice #${job.invoiceId} to email`);
                location.href = '/Invoice/Detail/' + job.invoiceId; // resumes via boot()→drive()
                return;
            }

            // 4. On the right page — compose/send. emailOne decides what happens next.
            await emailOne(s.idx);
            return;
        }
    }

    // Advance to the next job after a send (auto, or manual "Sent → Next").
    async function advanceJob() {
        let s = loadState();
        if (!s) return;
        const j = s.jobs[s.idx];
        if (j && j.emailStatus === 'composed') { j.emailStatus = 'sent'; j.sentAt = nowStamp(); }
        saveState(s);
        renderResults(s);
        await pushJobToMonday(s.idx);   // Monday write-back for the job just finished (guarded/idempotent)
        await restoreJobStatus(s.idx);  // put the job's pre-invoice status back (unless PM Stat. = Complete)
        s = loadState(); if (!s) return;
        s.idx += 1;
        saveState(s);
        renderResults(s);
        showNextButton(false);
        drive();
    }

    function finishRun(s) {
        s.running = false;
        saveState(s);
        renderResults(s);
        showNextButton(false);
        const sent = s.jobs.filter(j => j.emailStatus === 'sent').length;
        const appr = s.jobs.filter(j => j.prepStatus === 'approved').length;
        const already = s.jobs.filter(j => j.prepStatus === 'already-invoiced').length;
        const errs = s.jobs.filter(j => j.prepStatus === 'error' || j.emailStatus === 'error').length;
        setProgress(`Done. ${appr} approved, ${sent} emailed${already ? `, ${already} already-invoiced (Monday only)` : ''}, ${errs} error(s). Copy the results into Google Sheets.`);
        log('===== FINISHED =====', '#0af');
        setRunningUI(false);

        // Collect anything that needs a human, and make it unmissable at the end of the run.
        const flags = [];
        s.jobs.forEach(j => {
            if (j.prepStatus === 'error') flags.push(`• ${j.jobNumber} (${formatPO(j.po)}) — invoice error: ${j.error || 'unknown'}`);
            else if (j.emailStatus === 'error') flags.push(`• ${j.jobNumber} (${formatPO(j.po)}) — email error: ${j.error || 'unknown'}`);
            const m = j.mondayStatus || '';
            if (m.indexOf('skipped') === 0) flags.push(`• ${j.jobNumber} (${formatPO(j.po)}) — Monday NOT updated: ${m}`);
            else if (m === 'error') flags.push(`• ${j.jobNumber} (${formatPO(j.po)}) — Monday error: ${j.mondayError || 'unknown'}`);
            if (j.nominalError) flags.push(`• ${j.jobNumber} (${formatPO(j.po)}) — invoice ${j.invoiceNumber || '#' + j.invoiceId} lines NOT all on 202 - Projects Income: ${j.nominalError}`);
            if ((j.strayDrafts || []).length) flags.push(`• ${j.jobNumber} (${formatPO(j.po)}) — DELETE MANUALLY: leftover draft invoice(s) #${j.strayDrafts.join(', #')}`);
            if ((j.replacedDrafts || []).length) flags.push(`• ${j.jobNumber} (${formatPO(j.po)}) — FYI, existing draft(s) deleted and re-created: ${j.replacedDrafts.join('; ')}`);
            if (j.recipientNote) flags.push(`• ${j.jobNumber} (${formatPO(j.po)}) — no default email on customer "${j.customerName}": only ${AR_RECIPIENT} was filled in`);
            const sr = j.statusRestore || '';
            if (sr === 'error') flags.push(`• ${j.jobNumber} (${formatPO(j.po)}) — job status NOT put back (still "Invoiced"): ${j.statusError || 'unknown'}`);
            else if (sr.indexOf('skipped') === 0) flags.push(`• ${j.jobNumber} (${formatPO(j.po)}) — job status left as "Invoiced": ${sr}`);
        });
        if (flags.length) {
            log(`⚠ ${flags.length} item(s) need attention — see popup / Results.`, '#fd0');
            const shown = flags.slice(0, 40).join('\n');
            const more = flags.length > 40 ? `\n\n…and ${flags.length - 40} more — see the Results table.` : '';
            alert(`⚠ Run finished — ${flags.length} item(s) need manual attention:\n\n${shown}${more}`);
        } else {
            alert(`✓ Run finished cleanly — ${sent} emailed, ${appr} approved${already ? `, ${already} already-invoiced` : ''}. No items need attention.`);
        }
    }

    // =======================================================================
    // Start
    // =======================================================================
    function start() {
        const existing = loadState();
        if (existing && existing.running) { alert('A run is already in progress. Use Stop or Reset first.'); return; }

        const wantMonday = mondayCheck.checked;
        if (wantMonday && !mondayToken()) log('⚠ "Update Monday" is on but no Monday token is saved — click "Set Monday token" first, or the Monday step will error.', '#fd0');

        // Offer to resume a stopped, unfinished run so we never re-create done invoices.
        if (existing && existing.jobs && existing.idx < existing.jobs.length &&
            existing.jobs.some(j => j.prepStatus === 'approved' || j.prepStatus === 'error')) {
            if (confirm(`Resume the previous run from job ${existing.idx + 1}/${existing.jobs.length}?\n\nOK = resume where you stopped.\nCancel = start a NEW run from the box above.`)) {
                const s = loadState(); s.running = true; s.pushMonday = wantMonday; saveState(s);
                setRunningUI(true);
                log(`Resuming from job ${s.idx + 1}/${s.jobs.length}...`, '#0af');
                drive();
                return;
            }
        }

        const rows = parseRows(inputArea.value);
        if (!rows.length) { alert('Paste at least one "JobNumber <tab> PO" row.'); return; }

        const s = {
            running: true,
            autoSend: autoSendCheck.checked,
            skipEmail: skipEmailCheck.checked,
            pushMonday: wantMonday,
            replaceDrafts: replaceDraftsCheck.checked,
            idx: 0,
            jobs: rows.map(r => ({
                jobNumber: r.jobNumber, jobNumbers: r.jobNumbers || [r.jobNumber], po: r.po, bad: !!r.bad, quote: r.quote || '',
                jobId: null, siteName: '', siteId: '', reference: '',
                invoiceId: null, invoiceNumber: '', net: null, orderNumber: '',
                prepStatus: 'pending', emailStatus: '', sentAt: '', error: '', skipped: null, strayDrafts: null, replacedDrafts: null,
                statusBefore: '', statusBeforeName: '', statusRestore: '', statusError: '', pmStat: null,
                customerName: '', customerId: '', recipients: null, recipientNote: '',
                mondayStatus: '', mondayItemId: '', mondayError: '',
            })),
        };
        saveState(s);
        clearLog();
        setRunningUI(true);
        log(`Processing ${s.jobs.length} job(s), one at a time: create → approve → email${wantMonday ? ' → Monday' : ''} → next.`, '#0af');
        if (wantMonday) log('Monday update ON — each invoiced job sets its board item to "Invoiced" + Price Est. (matched by PO, then Job Ref).', '#0af');
        const nLogo = s.jobs.filter(j => j.quote).length;
        if (nLogo) log(`LOGOS: ${nLogo} row(s) carry a UP quote — payer + Monday use the "Members' logos Wework" board (all items with that UP Ref → Financial Status "Invoiced", moved to Invoiced).`, '#c9f');
        log(s.autoSend ? 'AUTO-SEND is ON — emails will be sent without pausing.' : 'DRY-RUN — each email is composed and paused for your review.', s.autoSend ? '#f80' : '#ff0');
        if (s.skipEmail) log('SKIP EMAIL is ON — invoices will be created & approved only.', '#ff0');
        drive();
    }

    function stopRun() {
        const s = loadState();
        if (s) { s.running = false; saveState(s); }
        setRunningUI(false);
        showNextButton(false);
        setProgress(`Stopped${s ? ` at job ${s.idx + 1}/${s.jobs.length}` : ''}. Press Start to resume from here, or Reset to clear.`);
    }

    function resetRun() {
        if (!confirm('Clear the current run and all results?')) return;
        clearState();
        clearLog();
        if (resultsArea) resultsArea.value = '';
        setRunningUI(false);
        setProgress('Ready. Paste "JobNumber <tab> PO" rows and click Start.');
    }

    // =======================================================================
    // Output — TSV for Google Sheets
    // =======================================================================
    const TSV_HEADERS = ['Job Number', 'PO', 'Site', 'SITEID', 'Customer Order No', 'Invoice ID', 'Invoice No', 'Net (ex VAT)', 'Status', 'Sent At', 'Monday', 'PM Stat.', 'Job Status', 'Notes / Error'];
    function toTSV(s) {
        const lines = [TSV_HEADERS.join('\t')];
        s.jobs.forEach(j => {
            const status = j.prepStatus === 'error' ? 'ERROR (prep)'
                : j.prepStatus === 'already-invoiced' ? 'Already invoiced (Monday only)'
                : j.emailStatus === 'sent' ? 'Sent'
                : j.emailStatus === 'composed' ? 'Composed (not sent)'
                : j.emailStatus === 'error' ? 'ERROR (email)'
                : j.prepStatus === 'approved' ? 'Approved' : 'Pending';
            const monday = j.mondayStatus === 'error' ? ('ERROR: ' + (j.mondayError || '')) : (j.mondayStatus || '');
            // Note the job numbers we passed over (already invoiced / no costs) so the sheet
            // shows why the invoiced job isn't the first one in the cell.
            const note = [
                (j.skipped || []).length ? 'skipped ' + j.skipped.join('; ') : '',
                (j.strayDrafts || []).length ? 'DELETE draft(s) #' + j.strayDrafts.join(', #') : '',
                (j.replacedDrafts || []).length ? 'replaced existing draft(s): ' + j.replacedDrafts.join('; ') : '',
                j.recipientNote ? 'recipients: ' + j.recipientNote : '',
                j.nominalError ? 'NOMINAL not set to 202: ' + j.nominalError : '',
                j.error || '',
            ].filter(Boolean).join(' | ');
            lines.push([
                j.jobNumber + (j.quote ? ` (${j.quote})` : ''), formatPO(j.po), j.siteName, j.siteId, j.reference,
                j.invoiceId || '', j.invoiceNumber || '', (j.net != null ? j.net : ''), status, j.sentAt || '', monday,
                j.pmStat || '', j.statusRestore === 'error' ? ('ERROR: ' + (j.statusError || '')) : (j.statusRestore || ''), note,
            ].map(x => String(x == null ? '' : x).replace(/\t/g, ' ').replace(/\r?\n/g, ' ')).join('\t'));
        });
        return lines.join('\n');
    }
    function renderResults(s) {
        if (resultsArea) resultsArea.value = toTSV(s);
    }

    // =======================================================================
    // UI
    // =======================================================================
    function createUI() {
        if (document.getElementById('jl-projinv-panel')) return;

        panel = document.createElement('div');
        panel.id = 'jl-projinv-panel';
        const c = document.createElement('div');
        c.style.cssText = 'position:fixed;top:10px;right:10px;z-index:99999;background:#1a1a2e;color:#eee;border-radius:8px;padding:16px;width:560px;max-height:90vh;display:flex;flex-direction:column;font-family:monospace;font-size:12px;box-shadow:0 4px 20px rgba(0,0,0,0.5);';

        const header = document.createElement('div');
        header.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;';
        const title = document.createElement('strong');
        title.style.fontSize = '14px';
        title.textContent = 'Project Invoicer' + (VERSION ? ' v' + VERSION : '');
        const closeBtn = document.createElement('button');
        closeBtn.style.cssText = 'background:none;border:none;color:#eee;font-size:18px;cursor:pointer;';
        closeBtn.textContent = 'X';
        closeBtn.addEventListener('click', () => { panel.style.display = 'none'; });
        header.appendChild(title); header.appendChild(closeBtn);

        const help = document.createElement('div');
        help.style.cssText = 'color:#9fb;margin-bottom:8px;line-height:1.4;';
        help.innerHTML = 'Paste one row per job: <b>Job Number</b> then a <b>tab</b> then <b>PO number</b> (paste straight from the sheet). If a job cell has two numbers, the first is used. A header row is fine — it\'s skipped automatically.<br>Ref becomes <b>PROJ | PO-XXXX - SITEID</b> (SITEID = first 6 letters of the site, no spaces).<br><b>Logos:</b> add a 3rd column with the <b>UP quote</b> (Job ⇥ PO ⇥ UP02773) — Monday then updates every item with that UP Ref on the Members\' logos board.';

        inputArea = document.createElement('textarea');
        inputArea.placeholder = 'PM0000579/001\tPO-01041292\nPM0000580/001\tPO-01041293';
        inputArea.style.cssText = 'width:100%;height:110px;box-sizing:border-box;background:#0a0a1a;color:#eee;border:1px solid #555;border-radius:4px;padding:8px;font-family:monospace;font-size:12px;margin-bottom:8px;';

        // Options row
        const opts = document.createElement('div');
        opts.style.cssText = 'display:flex;gap:16px;align-items:center;margin-bottom:8px;flex-wrap:wrap;';
        const mkCheck = (labelText, title) => {
            const l = document.createElement('label'); l.style.cssText = 'cursor:pointer;'; l.title = title || '';
            const cb = document.createElement('input'); cb.type = 'checkbox';
            l.appendChild(cb); l.appendChild(document.createTextNode(' ' + labelText));
            return { l, cb };
        };
        const a = mkCheck('Auto-send emails', 'When off (default), the script composes each email and stops so you can review and click Send yourself.');
        autoSendCheck = a.cb;
        const sk = mkCheck('Skip email (create + approve only)', 'Create and approve the invoices but do not open the email composer.');
        skipEmailCheck = sk.cb;
        const rd = mkCheck('Replace existing drafts', 'If the job already has a draft invoice, DELETE it (and its lines \u2014 irreversible) and create a fresh one. Off: the old draft is left alone and the job will usually invoice as \u00a30.');
        replaceDraftsCheck = rd.cb; replaceDraftsCheck.checked = true;
        const md = mkCheck('Update Monday', 'After each invoice, set the matching Monday item (board "Minor Projects - WW Active") Finance Stat → "Invoiced" and Price Est. (ex VAT) ← the invoice net total. Matches by PO Number, then Job Ref.');
        mondayCheck = md.cb; mondayCheck.checked = true;
        opts.appendChild(a.l); opts.appendChild(sk.l); opts.appendChild(rd.l); opts.appendChild(md.l);
        // Token via a native prompt + Tampermonkey storage — no password field for a
        // password manager to autofill/overwrite.
        const mondayStat = document.createElement('span');
        mondayStat.style.cssText = 'font-size:11px;';
        const refreshMondayStat = () => {
            const has = !!mondayToken();
            mondayStat.textContent = has ? '🔑 token saved' : '🔑 no token';
            mondayStat.style.color = has ? '#7d7' : '#fd0';
        };
        const mondayBtn = mkBtn('Set Monday token', '#334');
        mondayBtn.style.padding = '4px 10px';
        mondayBtn.title = 'Paste your Monday API token into the popup. Stored in Tampermonkey, persists across sessions.';
        mondayBtn.addEventListener('click', () => {
            const has = !!mondayToken();
            const t = prompt('Paste your Monday API token' + (has ? '\n(blank = keep current, "clear" = remove):' : ':'), '');
            if (t === null) return;                              // cancelled
            const v = t.trim();
            if (v === '') return;                                // keep existing
            if (v.toLowerCase() === 'clear') { GM_deleteValue(MONDAY_TOKEN_KEY); log('Monday token cleared.', '#fd0'); refreshMondayStat(); return; }
            GM_setValue(MONDAY_TOKEN_KEY, v); log('Monday token saved.', '#0fa'); refreshMondayStat();
        });
        opts.appendChild(mondayBtn); opts.appendChild(mondayStat);
        refreshMondayStat();

        // Controls
        const ctl = document.createElement('div');
        ctl.style.cssText = 'display:flex;gap:8px;align-items:center;margin-bottom:8px;flex-wrap:wrap;';
        startBtn = mkBtn('Start', '#0a8'); startBtn.addEventListener('click', start);
        stopBtn = mkBtn('Stop', '#a22'); stopBtn.style.display = 'none'; stopBtn.addEventListener('click', stopRun);
        nextBtn = mkBtn('Sent → Next ▶', '#c60'); nextBtn.style.display = 'none'; nextBtn.addEventListener('click', () => advanceJob());
        refillBtn = mkBtn('Re-fill emails', '#0b6e99'); refillBtn.style.display = 'none';
        refillBtn.title = 'Re-add the standard recipients if a template change cleared them.';
        refillBtn.addEventListener('click', async () => {
            const cur = loadState();
            const curJob = (cur && cur.jobs[cur.idx]) || {};
            const list = (curJob.recipients && curJob.recipients.length) ? curJob.recipients : (await recipientsFor(curJob)).list;
            const t = await setRecipients(list);
            const miss = list.filter(r => !t.some(x => x.toLowerCase() === r.toLowerCase()));
            log(miss.length ? `Re-fill: still missing ${miss.join(', ')}` : `Re-filled ${t.length} recipients.`, miss.length ? '#fd0' : '#8fd');
        });
        resetBtn = mkBtn('Reset', '#555'); resetBtn.addEventListener('click', resetRun);
        ctl.appendChild(startBtn); ctl.appendChild(stopBtn); ctl.appendChild(nextBtn); ctl.appendChild(refillBtn); ctl.appendChild(resetBtn);

        // Progress
        const pd = document.createElement('div');
        pd.style.cssText = 'margin-bottom:6px;';
        progressText = document.createElement('span');
        progressText.style.color = '#0fa';
        progressText.textContent = 'Ready. Paste "JobNumber <tab> PO" rows and click Start.';
        pd.appendChild(progressText);

        // Log
        logArea = document.createElement('div');
        logArea.style.cssText = 'flex:1;overflow-y:auto;background:#0a0a1a;padding:8px;border-radius:4px;max-height:34vh;min-height:80px;margin-bottom:8px;';

        // Results (TSV)
        const rHead = document.createElement('div');
        rHead.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;';
        const rLabel = document.createElement('span'); rLabel.textContent = 'Results (paste into Google Sheets):'; rLabel.style.color = '#aaa';
        copyBtn = mkBtn('Copy', '#08a');
        copyBtn.addEventListener('click', () => {
            resultsArea.select();
            navigator.clipboard.writeText(resultsArea.value).then(() => { copyBtn.textContent = 'Copied!'; setTimeout(() => copyBtn.textContent = 'Copy', 1200); }).catch(() => { document.execCommand('copy'); });
        });
        rHead.appendChild(rLabel); rHead.appendChild(copyBtn);
        resultsArea = document.createElement('textarea');
        resultsArea.readOnly = true;
        resultsArea.style.cssText = 'width:100%;height:90px;box-sizing:border-box;background:#0a0a1a;color:#9fd;border:1px solid #555;border-radius:4px;padding:8px;font-family:monospace;font-size:11px;';

        c.appendChild(header); c.appendChild(help); c.appendChild(inputArea);
        c.appendChild(opts); c.appendChild(ctl); c.appendChild(pd);
        c.appendChild(logArea); c.appendChild(rHead); c.appendChild(resultsArea);
        panel.appendChild(c);
        document.body.appendChild(panel);
        jlRegisterPanel(panel, SCRIPT_ID, SCRIPT_LABEL, SCRIPT_COLOR, SCRIPT_DESC);

        // Restore prior run + log into the panel (survives the email-step navigation).
        restoreLog();
        const s = loadState();
        if (s) {
            renderResults(s);
            if (s.running) setRunningUI(true);
        }
    }

    function mkBtn(text, color) {
        const b = document.createElement('button');
        b.textContent = text;
        b.style.cssText = `background:${color};color:#fff;border:none;padding:8px 14px;border-radius:4px;cursor:pointer;`;
        return b;
    }
    function appendLogLine(msg, color) {
        if (!logArea) return;
        const line = document.createElement('div');
        line.style.color = color || '#ccc';
        line.style.whiteSpace = 'pre-wrap';
        line.style.wordBreak = 'break-word';
        line.textContent = msg;
        logArea.appendChild(line);
        logArea.scrollTop = logArea.scrollHeight;
    }
    function log(msg, color) {
        const lines = loadLog();
        lines.push({ m: msg, c: color || '#ccc' });
        saveLog(lines);
        appendLogLine(msg, color);
    }
    function restoreLog() {
        if (!logArea) return;
        logArea.innerHTML = '';
        loadLog().forEach(l => appendLogLine(l.m, l.c));
    }
    function clearLog() {
        try { localStorage.removeItem(LOG_KEY); } catch (e) {}
        if (logArea) logArea.innerHTML = '';
    }
    const setProgress = (m) => { if (progressText) progressText.textContent = m; };
    function setRunningUI(running) {
        if (!startBtn) return;
        startBtn.style.display = running ? 'none' : 'inline-block';
        stopBtn.style.display = running ? 'inline-block' : 'none';
    }
    function showNextButton(show) {
        if (nextBtn) nextBtn.style.display = show ? 'inline-block' : 'none';
        if (refillBtn) refillBtn.style.display = show ? 'inline-block' : 'none';
    }

    // --- BOOT ---
    function boot() {
        createUI();
        // Resume the run after a navigation (drive() figures out prep vs. email).
        const s = loadState();
        if (s && s.running && !(s.updatedAt && Date.now() - s.updatedAt < STALE_RUN_MS)) {
            // Left over from an old/abandoned run — keep the panel closed, don't resume.
            s.running = false; localStorage.setItem(STATE_KEY, JSON.stringify(s));
            setRunningUI(false);
            setProgress(`Unfinished run found (${s.jobs.length} job(s), stopped at ${s.idx + 1}). Press Start to resume it, or Reset to clear.`);
            renderResults(s);
        } else if (s && s.running) {
            // Auto-open the panel so the user sees progress.
            if (panel && panel.style.display === 'none') { const btn = document.getElementById('jl-launch-' + SCRIPT_ID); if (btn) btn.click(); }
            setTimeout(drive, 800);
        }
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
