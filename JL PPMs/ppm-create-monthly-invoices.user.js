// ==UserScript==
// @name         Joblogic - PPM Create Monthly Invoices From Table
// @namespace    http://tampermonkey.net/
// @version      1.1.0
// @description  Paste a PPM contract table (TSV with headers incl. PPM Contract No., Monthly Value, Start Date). For each contract, creates N (default 12) monthly DRAFT invoices for the monthly value, starting on the start date. Skips months that already have an invoice raised on that date. Preview (dry-run) before creating; each run verifies against the contract's invoice list. Collapses into the shared JL dock.
// @match        https://go.joblogic.com/PPMContract
// @match        https://go.joblogic.com/PPMContract?*
// @match        https://go.joblogic.com/Invoice
// @match        https://go.joblogic.com/Invoice?*
// @grant        none
// @run-at       document-idle
// @downloadURL  https://raw.githubusercontent.com/joesegal-ops/TMJSScripts/main/JL%20PPMs/ppm-create-monthly-invoices.user.js
// @updateURL    https://raw.githubusercontent.com/joesegal-ops/TMJSScripts/main/JL%20PPMs/ppm-create-monthly-invoices.user.js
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

    const VERSION = '1.1.0';
    const SCRIPT_ID = 'ppm-create-monthly-invoices';
    const SCRIPT_LABEL = '🧾 PPM Monthly Invoices';
    const SCRIPT_COLOR = '#6b3fa0';
    const SCRIPT_DESC = 'Paste a PPM contract table (with its header row). Needs columns "PPM Contract No.", "Monthly Value" and "Start Date". For each contract, creates monthly DRAFT invoices (default 12) for the monthly value, the first on the start date, then the same day each following month. Months that already have an invoice raised on that date are skipped. Always Preview first.';

    // Joblogic sits behind an Azure WAF that rate-limits per IP: ~43 req/min is safe.
    const MIN_REQUEST_INTERVAL = 1400;
    const BACKOFF = [1500, 3000, 6000, 12000, 20000];
    const EPS = 0.005;

    // --- STATE ---
    let panel, logArea, tableInput, monthsInput, previewBtn, runBtn, stopBtn, progressText;
    let running = false;
    let plan = null; // [{ contract, monthly, invoices:[{date, due, desc}] }]

    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const fmtMoney = (n) => (n < 0 ? '-' : '') + '£' + Math.abs(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    // =======================================================================
    // Request layer: throttle + WAF retry + stale-token detection
    // =======================================================================
    let lastReq = 0, currentInterval = MIN_REQUEST_INTERVAL;
    async function throttle() {
        const wait = lastReq + currentInterval - Date.now();
        if (wait > 0) await sleep(wait);
        lastReq = Date.now();
    }
    function isWafBlock(r, body) {
        if (![403, 429, 503].includes(r.status)) return false;
        return /Azure-Application-Gateway/i.test(r.headers.get('server') || '') || /<html/i.test(body || '');
    }
    // Returns parsed JSON. Throws on anything that isn't a JSON body — callers must HALT on throw,
    // never treat it as a per-item result (an empty body = stale antiforgery token).
    async function jlFetchJson(url, opts) {
        let lastErr = '';
        for (let i = 0; i <= BACKOFF.length; i++) {
            await throttle();
            let r, txt;
            try {
                r = await fetch(url, Object.assign({ credentials: 'same-origin' }, opts));
                txt = await r.text();
            } catch (e) { lastErr = e.message || String(e); await sleep(BACKOFF[i] || 20000); continue; }
            if (isWafBlock(r, txt)) {
                lastErr = 'HTTP ' + r.status + ' (WAF rate limit)';
                currentInterval = Math.min(4000, currentInterval + 200);
                await sleep(BACKOFF[i] || 20000);
                continue;
            }
            if (!txt.trim()) throw new Error('empty body (HTTP ' + r.status + ') — antiforgery token is stale; reload the page');
            if (/^\s*</.test(txt)) throw new Error('returned HTML (HTTP ' + r.status + ')');
            try { return JSON.parse(txt); } catch (e) { throw new Error('unparseable body (HTTP ' + r.status + '): ' + txt.slice(0, 120)); }
        }
        throw new Error(lastErr || 'request failed');
    }
    async function jlFetchText(url) {
        let lastErr = '';
        for (let i = 0; i <= BACKOFF.length; i++) {
            await throttle();
            try {
                const r = await fetch(url, { credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } });
                const txt = await r.text();
                if (isWafBlock(r, txt)) { lastErr = 'WAF ' + r.status; currentInterval = Math.min(4000, currentInterval + 200); await sleep(BACKOFF[i] || 20000); continue; }
                if (!r.ok) throw new Error('HTTP ' + r.status);
                return txt;
            } catch (e) { lastErr = e.message || String(e); await sleep(BACKOFF[i] || 20000); }
        }
        throw new Error(lastErr || 'request failed');
    }

    let pageToken = '';
    function getToken() {
        if (pageToken) return pageToken;
        const el = document.querySelector('input[name="__RequestVerificationToken"]');
        return el ? el.value : '';
    }
    async function refreshToken() {
        const html = await jlFetchText(location.pathname);
        const t = (html.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/) || [])[1];
        if (!t) throw new Error('could not refresh antiforgery token');
        pageToken = t;
    }
    // Form-encoded POST with one automatic token refresh on an empty body.
    async function postForm(url, params, token) {
        const send = (tk) => jlFetchJson(url, {
            method: 'POST',
            headers: { 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', '__RequestVerificationToken': tk },
            body: new URLSearchParams(params).toString()
        });
        try { return await send(token || getToken()); }
        catch (e) {
            if (token || !/empty body/.test(e.message)) throw e;
            await refreshToken();
            return await send(getToken());
        }
    }

    // =======================================================================
    // Joblogic API
    // =======================================================================
    async function resolveContract(term) {
        const d = await postForm('/api/PPMContract/SearchPPMContract', { SearchTerm: term, PageNumber: 1, PageSize: 50 });
        const list = (d && d.AdditionalData && d.AdditionalData.PPMContracts) || [];
        const c = list.find(x => String(x.PPMContractNumber || '').trim().toUpperCase() === term.toUpperCase());
        if (!c) return null;
        return { cid: c.UniqueId, number: c.PPMContractNumber, site: c.SiteName, customer: c.CustomerName, planRef: c.PlanReference, start: c.StartDate, end: c.EndDate };
    }

    // Every PPM invoice (approved + draft, incl. credits) on a contract.
    async function getContractInvoices(cid) {
        const out = [];
        for (const tab of [0, 1]) { // 0 = approved invoices, 1 = draft invoices
            let pageIndex = 1;
            for (let guard = 0; guard < 20; guard++) {
                const d = await postForm('/api/Invoice/SearchInvoice', {
                    SearchTerm: '', PageIndex: pageIndex, PageSize: 200, SelectedTab: tab,
                    OrderBy: 0, SearchingEntity: 4, EntityType: 17,
                    IncludeStandardInvoices: false, IncludePPMInvoices: true, IncludeCGroupInvoices: false,
                    IncludeHireInvoices: false, IncludeProjectInvoices: false, IncludeSORInvoices: false,
                    ppmContractId: cid, PPMContractId: cid
                });
                const ad = (d && d.AdditionalData) || {};
                const batch = ad.Invoices || [];
                batch.forEach(x => { if (x.PPMContractId === cid && !x.IsCredit) out.push(x); });
                const total = ad.TotalSelectedTabCount != null ? ad.TotalSelectedTabCount : batch.length;
                if (batch.length < 200 || pageIndex * 200 >= total) break;
                pageIndex++;
            }
        }
        return out;
    }

    // The contract's own Add Invoice modal: defaults (tax, nominal, payment terms) + a fresh token.
    async function getCreateDefaults(cid) {
        const html = await jlFetchText('/PPMInvoice/CreateModal?ppmContractId=' + encodeURIComponent(cid));
        const token = (html.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/) || [])[1];
        const m = extractObject(html, 'var PPMAddInvoicePM =');
        if (!token || !m || m.PPMContractId !== cid) throw new Error('could not read the Add Invoice modal');
        if (!m.TaxCodeId || !m.NominalCodeId) throw new Error('Add Invoice modal has no default tax/nominal code');
        return { token, model: m };
    }

    // JL refuses Create ("Please add your Invoice Header details…") when the contract's
    // Invoice Header tab has no invoice address. These invoices go to the SITE BILLING address
    // (SelectedAddressType 5); other types: 0 none, 1 customer, 2 site, 3 other, 4 customer billing.
    const addrText = (a) => [a && a.Name, a && a.Address1, a && a.Postcode].filter(Boolean).join(', ');
    async function getInvoiceAddress(cid) {
        const html = await jlFetchText('/InvoiceHeader/GetInvoiceHeaderPPMContract?ppmContractId=' + encodeURIComponent(cid));
        const m = extractObject(html, 'var invoiceHeaderModel =');
        if (!m) throw new Error('could not read the contract\'s Invoice Header tab');
        const a = m.Address || {};
        return { type: a.SelectedAddressType || 0, text: addrText(a) };
    }
    // The Site (Billing) form from the contract's "Select Invoice Address" modal → its field values,
    // or null when the site has no billing address.
    async function getSiteBillingFields(cid) {
        const html = await jlFetchText('/InvoiceHeader/AddressSelectPPMContract?ppmContractId=' + encodeURIComponent(cid));
        const i = html.indexOf('<form id="siteBillingInvoiceAddress"');
        if (i < 0) return null;
        const doc = new DOMParser().parseFromString(html.slice(i, html.indexOf('</form>', i) + 7), 'text/html');
        const f = {};
        doc.querySelectorAll('input[name]').forEach(x => { f[x.name] = x.value; });
        if (f.PPMContractId !== cid || !String(f['SiteBilling.Name'] || '').trim()) return null;
        return f;
    }
    // Same call as clicking Site (Billing) → Select in the modal. Verifies the saved type.
    async function setSiteBillingAddress(cid, fields) {
        const send = (tk) => {
            const fd = new FormData();
            fd.append('SelectedAddressType', 'SITEBILLING');
            Object.keys(fields).forEach(k => fd.append(k, fields[k]));
            return jlFetchJson('/api/PPMContract/EditAddress', { method: 'POST', headers: { 'X-Requested-With': 'XMLHttpRequest', '__RequestVerificationToken': tk }, body: fd });
        };
        let j;
        try { j = await send(getToken()); }
        catch (e) { if (!/empty body/.test(e.message)) throw e; await refreshToken(); j = await send(getToken()); }
        const ad = j && j.AdditionalData;
        if (!j || j.success === false || !ad || ad.AddressType !== 5) throw new Error('setting the Site Billing invoice address failed: ' + JSON.stringify(j && (j.errors || j.Message)).slice(0, 160));
        return addrText(ad);
    }

    function extractObject(html, needle) {
        const at = html.indexOf(needle);
        if (at < 0) return null;
        const start = html.indexOf('{', at);
        let depth = 0, inStr = false;
        for (let i = start; i < html.length; i++) {
            const ch = html[i];
            if (inStr) { if (ch === '\\') i++; else if (ch === '"') inStr = false; continue; }
            if (ch === '"') inStr = true;
            else if (ch === '{') depth++;
            else if (ch === '}') { depth--; if (depth === 0) { try { return JSON.parse(html.slice(start, i + 1)); } catch (e) { return null; } } }
        }
        return null;
    }

    // POST /api/PPMInvoice/Create — what the contract's "Add Invoice" modal submits.
    async function createInvoice(defaults, cid, inv, value) {
        const M = defaults.model;
        const params = {
            Id: '', PPMContractId: cid, InvoiceHasBeenGenerated: 'False',
            InvoiceDate: inv.date, PaymentDueDate: inv.due,
            Description: inv.desc, Value: value.toFixed(2),
            Discount_Amount: '', Discount_Percentage: '',
            TaxCodeId_input: M.TaxCodeDescription || '', TaxCodeId: M.TaxCodeId, TaxCodeValue: M.TaxCodeValue,
            NominalCodeId_input: M.NominalCodeDescription || '', NominalCodeId: M.NominalCodeId,
            __RequestVerificationToken: defaults.token
        };
        const j = await postForm('/api/PPMInvoice/Create', params, defaults.token);
        if (!j || j.success === false) {
            const errs = (j && (j.errors || j.Errors || j.Message || j.message)) || 'success=false';
            throw new Error('Create refused: ' + (Array.isArray(errs) ? errs.join('; ') : JSON.stringify(errs)).slice(0, 200));
        }
        return j;
    }

    // =======================================================================
    // Dates
    // =======================================================================
    const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
    // Returns {y, m (0-based), d} or null. Accepts 14/10/2026, 14 Oct 2026, 2026-10-14, /Date(ms)/, ISO.
    function parseDate(s) {
        s = String(s || '').trim();
        if (!s) return null;
        let m;
        if ((m = s.match(/\/Date\((-?\d+)/))) { const dt = new Date(+m[1]); return { y: dt.getFullYear(), m: dt.getMonth(), d: dt.getDate() }; }
        if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return valid(+m[1], +m[2] - 1, +m[3]);
        if ((m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/))) return valid(+m[3], +m[2] - 1, +m[1]);
        if ((m = s.match(/^(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{4})/)) && MON[m[2].toLowerCase()] != null) return valid(+m[3], MON[m[2].toLowerCase()], +m[1]);
        return null;
    }
    function valid(y, m, d) {
        const dt = new Date(y, m, d);
        return (dt.getFullYear() === y && dt.getMonth() === m && dt.getDate() === d) ? { y, m, d } : null;
    }
    const toDate = (p) => new Date(p.y, p.m, p.d);
    const fmt = (dt) => String(dt.getDate()).padStart(2, '0') + '/' + String(dt.getMonth() + 1).padStart(2, '0') + '/' + dt.getFullYear();
    const sameDay = (a, b) => a && b && a.y === b.y && a.m === b.m && a.d === b.d;
    // Same day-of-month as the start, i months later (clamped to month end: 31 Jan → 28 Feb).
    function addMonths(p, i) {
        const y = p.y + Math.floor((p.m + i) / 12), m = (p.m + i) % 12;
        const last = new Date(y, m + 1, 0).getDate();
        return new Date(y, m, Math.min(p.d, last));
    }
    function dueDate(dt, M) {
        const days = Number(M.PaymentDueInDays) || 0;
        const base = M.PaymentDueType === 2 ? new Date(dt.getFullYear(), dt.getMonth() + 1, 0) : new Date(dt); // 2 = end of month
        base.setDate(base.getDate() + days);
        return base;
    }
    function buildSchedule(start, months, M) {
        const out = [];
        for (let i = 0; i < months; i++) {
            const from = addMonths(start, i);
            const to = addMonths(start, i + 1); to.setDate(to.getDate() - 1);
            out.push({ dateObj: from, date: fmt(from), due: fmt(dueDate(from, M)), desc: 'Invoice (' + fmt(from) + ' - ' + fmt(to) + ')' });
        }
        return out;
    }

    // =======================================================================
    // Table parsing (header-driven TSV)
    // =======================================================================
    function parseAmount(str) {
        const m = String(str || '').replace(/[,£\s]/g, '').match(/-?\d+(?:\.\d+)?/);
        return m ? parseFloat(m[0]) : NaN;
    }
    function parseTable(text) {
        const lines = text.split(/\r?\n/).filter(l => l.trim());
        const hi = lines.findIndex(l => /ppm\s*contract\s*no/i.test(l));
        if (hi < 0) return { error: 'No header row found — paste the table including the header ("PPM Contract No.", "Monthly Value", "Start Date").' };
        const head = lines[hi].split('\t').map(h => h.trim().toLowerCase());
        const cNo = head.findIndex(h => /ppm\s*contract\s*no/.test(h));
        const cVal = head.findIndex(h => /monthly\s*value/.test(h));
        const cStarts = head.map((h, i) => /^start\s*date$/.test(h) ? i : -1).filter(i => i >= 0);
        const cSite = head.findIndex(h => /^site\s*name$/.test(h));
        if (cVal < 0) return { error: 'No "Monthly Value" column in the header.' };
        if (!cStarts.length) return { error: 'No "Start Date" column in the header.' };
        const rows = [], seen = new Set();
        for (const line of lines.slice(hi + 1)) {
            const cells = line.split('\t');
            const term = String(cells[cNo] || '').trim().toUpperCase();
            if (!/^PM\d+$/.test(term)) continue;
            const row = { term, site: cSite >= 0 ? (cells[cSite] || '').trim() : '', monthly: parseAmount(cells[cVal]), problems: [] };
            // Use the LAST Start Date column (the planning column), cross-check against any other.
            const starts = cStarts.map(i => ({ raw: (cells[i] || '').trim(), p: parseDate(cells[i]) })).filter(s => s.raw);
            const good = starts.filter(s => s.p);
            row.start = good.length ? good[good.length - 1].p : null;
            if (!row.start) row.problems.push('no valid Start Date (' + (starts.map(s => s.raw).join(' / ') || 'blank') + ')');
            else if (good.some(s => !sameDay(s.p, row.start))) row.problems.push('Start Date columns disagree (' + good.map(s => s.raw).join(' vs ') + ') — using ' + fmt(toDate(row.start)));
            if (!isFinite(row.monthly) || row.monthly <= 0) row.problems.push('no valid Monthly Value ("' + (cells[cVal] || '') + '")');
            if (seen.has(term)) { row.problems.push('duplicate row — ignored'); row.dup = true; }
            seen.add(term);
            rows.push(row);
        }
        return { rows };
    }

    // =======================================================================
    // UI
    // =======================================================================
    function createUI() {
        if (document.getElementById('jl-ppmmonthlyinv-panel')) return;
        panel = document.createElement('div');
        panel.id = 'jl-ppmmonthlyinv-panel';
        const c = document.createElement('div');
        c.style.cssText = 'position:fixed;top:10px;right:10px;z-index:99999;background:#1a1a2e;color:#eee;border-radius:8px;padding:16px;width:640px;max-height:88vh;display:flex;flex-direction:column;font-family:monospace;font-size:12px;box-shadow:0 4px 20px rgba(0,0,0,0.5);';

        const header = document.createElement('div');
        header.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;';
        const title = document.createElement('strong');
        title.style.fontSize = '14px';
        title.innerHTML = '🧾 PPM Create Monthly Invoices <span style="font-weight:400;color:#8a8ab5;font-size:11px;">v' + VERSION + '</span>';
        const closeBtn = document.createElement('button');
        closeBtn.style.cssText = 'background:none;border:none;color:#eee;font-size:18px;cursor:pointer;';
        closeBtn.textContent = '✕';
        closeBtn.addEventListener('click', () => { panel.style.display = 'none'; });
        header.appendChild(title); header.appendChild(closeBtn);

        const rules = document.createElement('div');
        rules.style.cssText = 'background:#241638;border-left:3px solid #6b3fa0;border-radius:4px;padding:8px 10px;margin-bottom:8px;line-height:1.5;color:#dcd0ee;';
        rules.innerHTML = 'Paste the contract table <b>with its header row</b>. Uses <b>PPM Contract No.</b>, <b>Monthly Value</b> and <b>Start Date</b> (the last Start Date column).<br>' +
            'Per contract: one <b>draft</b> invoice per month for the monthly value (ex VAT), raised on the start date then the same day each month; ' +
            'description <i>Invoice (dd/mm/yyyy - dd/mm/yyyy)</i>. Tax code, nominal code and payment terms are the contract\'s own Add Invoice defaults. Invoices go to the <b>Site Billing</b> address — set on the contract if it has another (or none).<br>' +
            '• Months that already have an invoice raised on that date are <b>skipped</b>, so a re-run is safe.<br>' +
            '<span style="color:#ff9;">Creates real invoices — always Preview first.</span>';

        const lbl = document.createElement('div');
        lbl.style.cssText = 'color:#aaa;margin-bottom:4px;';
        lbl.textContent = 'Contract table (TSV, copied from the sheet):';

        tableInput = document.createElement('textarea');
        tableInput.rows = 7;
        tableInput.placeholder = 'PPM Contract No.\tSite Name\t…\tMonthly Value\tStart Date\nPM0003646\t80 George Street EDI01\t…\t£248.85\t14 Oct 2026';
        tableInput.style.cssText = 'width:100%;box-sizing:border-box;background:#0a0a1a;color:#eee;border:1px solid #555;border-radius:4px;padding:8px;font-family:monospace;font-size:12px;resize:vertical;margin-bottom:8px;white-space:pre;';
        tableInput.addEventListener('input', () => { plan = null; runBtn.disabled = true; runBtn.style.opacity = '0.5'; });

        const controls = document.createElement('div');
        controls.style.cssText = 'display:flex;gap:8px;align-items:center;margin-bottom:8px;flex-wrap:wrap;';
        const mLbl = document.createElement('label');
        mLbl.textContent = 'Months:';
        monthsInput = document.createElement('input');
        monthsInput.type = 'number'; monthsInput.min = '1'; monthsInput.max = '60'; monthsInput.value = '12';
        monthsInput.style.cssText = 'width:52px;background:#0a0a1a;color:#eee;border:1px solid #555;border-radius:4px;padding:6px;font-family:monospace;';
        monthsInput.addEventListener('input', () => { plan = null; runBtn.disabled = true; runBtn.style.opacity = '0.5'; });
        previewBtn = mkBtn('Preview (dry run)', '#08a');
        previewBtn.addEventListener('click', () => runPreview());
        runBtn = mkBtn('Create invoices', '#6b3fa0');
        runBtn.disabled = true; runBtn.style.opacity = '0.5';
        runBtn.addEventListener('click', () => confirmAndApply());
        stopBtn = mkBtn('Stop', '#a22');
        stopBtn.style.display = 'none';
        stopBtn.addEventListener('click', () => { running = false; });
        controls.append(mLbl, monthsInput, previewBtn, runBtn, stopBtn);

        const progressDiv = document.createElement('div');
        progressDiv.style.marginBottom = '6px';
        progressText = document.createElement('span');
        progressText.style.color = '#0fa';
        progressText.textContent = 'Paste the table, then Preview.';
        progressDiv.appendChild(progressText);

        logArea = document.createElement('div');
        logArea.style.cssText = 'flex:1;overflow:auto;background:#0a0a1a;padding:8px;border-radius:4px;max-height:52vh;white-space:pre-wrap;word-break:break-word;';

        c.append(header, rules, lbl, tableInput, controls, progressDiv, logArea);
        panel.appendChild(c);
        document.body.appendChild(panel);
        jlRegisterPanel(panel, SCRIPT_ID, SCRIPT_LABEL, SCRIPT_COLOR, SCRIPT_DESC);
    }
    function mkBtn(text, bg) {
        const b = document.createElement('button');
        b.textContent = text;
        b.style.cssText = 'background:' + bg + ';color:#fff;border:none;padding:8px 14px;border-radius:4px;cursor:pointer;font-family:monospace;font-size:12px;';
        return b;
    }
    function log(msg, color) {
        const line = document.createElement('div');
        line.style.color = color || '#ccc';
        line.textContent = msg;
        logArea.appendChild(line);
        logArea.scrollTop = logArea.scrollHeight;
    }
    const setProgress = (m) => { progressText.textContent = m; };
    function setBusy(b) {
        running = b;
        previewBtn.disabled = b; previewBtn.style.opacity = b ? '0.5' : '1';
        if (b) { runBtn.disabled = true; runBtn.style.opacity = '0.5'; }
        stopBtn.style.display = b ? 'inline-block' : 'none';
    }

    // =======================================================================
    // Preview
    // =======================================================================
    async function runPreview() {
        if (running) return;
        const months = parseInt(monthsInput.value, 10);
        if (!(months >= 1 && months <= 60)) { alert('Months must be 1–60.'); return; }
        const parsed = parseTable(tableInput.value);
        if (parsed.error) { alert(parsed.error); return; }
        if (!parsed.rows.length) { alert('No rows with a PM contract number under the header.'); return; }

        setBusy(true);
        logArea.innerHTML = '';
        plan = null;
        log('=== PREVIEW (dry run) — nothing will be created ===', '#ff0');
        log(parsed.rows.length + ' contract row(s), ' + months + ' month(s) each.', '#0af');
        log('');

        const stats = { contracts: 0, toCreate: 0, existing: 0, bad: 0, value: 0, addr: 0 };
        const built = [];
        try {
            for (let ri = 0; ri < parsed.rows.length; ri++) {
                if (!running) { log('Stopped by user.', '#f55'); break; }
                const row = parsed.rows[ri];
                setProgress('Checking ' + (ri + 1) + '/' + parsed.rows.length + ': ' + row.term);
                const hard = row.problems.filter(p => !/disagree/.test(p));
                if (row.dup || hard.length) { log('✗ ' + row.term + ' — ' + row.problems.join('; '), '#f55'); stats.bad++; continue; }

                const contract = await resolveContract(row.term);
                if (!contract) { log('✗ ' + row.term + ' — no PPM contract with that exact number.', '#f55'); stats.bad++; continue; }
                stats.contracts++;
                log('▸ ' + contract.number + '  · ' + contract.site + '  · ' + fmtMoney(row.monthly) + '/month', '#fff');
                row.problems.forEach(p => log('  ! ' + p, '#fb0'));
                if (row.site && contract.site && row.site.toLowerCase() !== String(contract.site).toLowerCase())
                    log('  ! site in table "' + row.site + '" ≠ Joblogic "' + contract.site + '"', '#fb0');

                const addr = await getInvoiceAddress(contract.cid);
                let billing = null;
                if (addr.type === 5) log('  invoice to (Site Billing): ' + addr.text, '#aaa');
                else {
                    billing = await getSiteBillingFields(contract.cid);
                    if (!billing) { log('  ✗ the site has no Site Billing address — add it on the site, then preview again.', '#f55'); stats.bad++; continue; }
                    log('  invoice address will be set to Site Billing: ' + addrText({ Name: billing['SiteBilling.Name'], Address1: billing['SiteBilling.Address1'], Postcode: billing['SiteBilling.Postcode'] }) +
                        (addr.text ? '   (currently ' + ['none', 'Customer', 'Site', 'Other', 'Customer Billing'][addr.type] + ': ' + addr.text + ')' : '   (currently none)'), '#fc8');
                    stats.addr++;
                }
                const defaults = await getCreateDefaults(contract.cid);
                const M = defaults.model;
                const existing = await getContractInvoices(contract.cid);
                const existingDates = existing.map(x => parseDate(x.DateRaised)).filter(Boolean);
                if (existing.length) log('  contract already has ' + existing.length + ' invoice(s)', '#fb0');

                const sched = buildSchedule(row.start, months, M);
                const endP = parseDate(contract.end);
                const toCreate = [];
                sched.forEach(inv => {
                    const p = { y: inv.dateObj.getFullYear(), m: inv.dateObj.getMonth(), d: inv.dateObj.getDate() };
                    if (existingDates.some(e => sameDay(e, p))) { log('    · ' + inv.date + ' — invoice already raised on this date, skip', '#888'); stats.existing++; return; }
                    const after = endP && inv.dateObj > toDate(endP) ? '   (after contract end ' + contract.end + ')' : '';
                    log('    • ' + inv.date + '  due ' + inv.due + '  ' + fmtMoney(row.monthly) + '  ' + inv.desc + after, after ? '#fc8' : '#9fd');
                    toCreate.push(inv);
                });
                if (!toCreate.length) continue;
                log('  tax ' + M.TaxCodeDescription + ' · nominal ' + M.NominalCodeDescription + ' · ' + toCreate.length + ' × ' + fmtMoney(row.monthly) + ' = ' + fmtMoney(row.monthly * toCreate.length) + ' ex VAT', '#aaa');
                stats.toCreate += toCreate.length;
                stats.value += row.monthly * toCreate.length;
                built.push({ contract, monthly: row.monthly, invoices: toCreate, billing });
            }
        } catch (e) {
            log('');
            log('✗ HALTED — ' + e.message, '#f55');
            log('Preview is incomplete. Reload the page and preview again.', '#f55');
            setProgress('Halted.');
            setBusy(false);
            return;
        }

        log('');
        log('===== PREVIEW SUMMARY =====', '#0af');
        log('Contracts matched: ' + stats.contracts, '#ccc');
        log('Invoices to create: ' + stats.toCreate + '  (' + fmtMoney(stats.value) + ' ex VAT)', stats.toCreate ? '#9fd' : '#888');
        log('Already raised (skipped): ' + stats.existing, '#888');
        log('Contracts switching to the Site Billing invoice address: ' + stats.addr, stats.addr ? '#fc8' : '#888');
        log('Rows with problems: ' + stats.bad, stats.bad ? '#f55' : '#888');
        const stopped = !running;
        setBusy(false);
        if (stats.toCreate && !stopped && built.length) {
            plan = built;
            runBtn.disabled = false; runBtn.style.opacity = '1';
            setProgress('Preview ready — ' + stats.toCreate + ' invoice(s). Review, then Create.');
        } else setProgress(stopped ? 'Stopped — preview incomplete.' : 'Nothing to create.');
    }

    // =======================================================================
    // Apply
    // =======================================================================
    function confirmAndApply() {
        if (!plan) { alert('Run Preview first.'); return; }
        const n = plan.reduce((s, c) => s + c.invoices.length, 0);
        const v = plan.reduce((s, c) => s + c.invoices.length * c.monthly, 0);
        const a = plan.filter(c => c.billing).length;
        if (confirm('Create ' + n + ' draft invoice(s) (' + fmtMoney(v) + ' ex VAT) across ' + plan.length + ' contract(s)?' +
            (a ? '\n\nThis also sets the invoice address to Site Billing on ' + a + ' contract(s).' : ''))) applyPlan();
    }

    async function applyPlan() {
        if (running || !plan) return;
        const work = plan; plan = null;
        setBusy(true);
        logArea.innerHTML = '';
        log('=== CREATING INVOICES ===', '#f66');
        log('');
        const total = work.reduce((s, c) => s + c.invoices.length, 0);
        const stats = { created: 0, verified: 0, skipped: 0, errors: 0 };
        let done = 0;
        try {
            for (const cp of work) {
                if (!running) { log('Stopped by user.', '#f55'); break; }
                const cid = cp.contract.cid;
                log('▸ ' + cp.contract.number + '  · ' + cp.contract.site, '#fff');
                // Re-check right before writing: someone (or a previous run) may have added some since preview.
                const before = (await getContractInvoices(cid)).map(x => parseDate(x.DateRaised)).filter(Boolean);
                if (cp.billing) {
                    const t = await setSiteBillingAddress(cid, cp.billing);
                    log('    ✓ invoice address set to Site Billing: ' + t, '#0fa');
                }
                const defaults = await getCreateDefaults(cid);
                const made = [];
                for (const inv of cp.invoices) {
                    if (!running) break;
                    setProgress('Creating ' + (++done) + '/' + total + ' — ' + cp.contract.number + ' ' + inv.date);
                    const p = { y: inv.dateObj.getFullYear(), m: inv.dateObj.getMonth(), d: inv.dateObj.getDate() };
                    if (before.some(e => sameDay(e, p))) { log('    · ' + inv.date + ' — already raised, skip', '#888'); stats.skipped++; continue; }
                    try {
                        await createInvoice(defaults, cid, inv, cp.monthly);
                        log('    ✓ ' + inv.date + '  ' + fmtMoney(cp.monthly) + '  ' + inv.desc, '#0fa');
                        stats.created++;
                        made.push(p);
                    } catch (e) {
                        if (/empty body|returned HTML|unparseable/.test(e.message)) throw e; // transport failure → halt
                        log('    ✗ ' + inv.date + ' — ' + e.message, '#f55');
                        stats.errors++;
                    }
                }
                // Verify against the contract's invoice list (defeats silent no-ops).
                if (made.length) {
                    const after = await getContractInvoices(cid);
                    made.forEach(p => {
                        const hit = after.find(x => sameDay(parseDate(x.DateRaised), p));
                        const net = hit && (hit.TotalExcludingVatDecimal != null ? Number(hit.TotalExcludingVatDecimal) : null);
                        const label = fmt(toDate(p));
                        if (!hit) { log('    ⚠ ' + label + ' — not found in the contract\'s invoice list after create', '#fb0'); stats.errors++; }
                        else if (net != null && Math.abs(net - cp.monthly) > EPS) { log('    ⚠ ' + label + ' — found but net is ' + fmtMoney(net), '#fb0'); stats.errors++; }
                        else stats.verified++;
                    });
                    log('    verified ' + made.length + ' on the contract\'s invoice list', '#8c8');
                }
            }
        } catch (e) {
            log('');
            log('✗ HALTED — ' + e.message, '#f55');
            log('Reload the page and Preview again: already-created months are detected and skipped.', '#f55');
        }
        log('');
        log('===== SUMMARY =====', '#0af');
        log('Created: ' + stats.created + '   verified: ' + stats.verified, stats.created ? '#0fa' : '#888');
        log('Skipped (already raised): ' + stats.skipped, '#888');
        log('Errors / unverified: ' + stats.errors, stats.errors ? '#f55' : '#888');
        setProgress('Done. Created ' + stats.created + ', errors ' + stats.errors + '.');
        setBusy(false);
    }

    // --- BOOT ---
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', createUI);
    else createUI();
})();
