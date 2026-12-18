// ==UserScript==
// @name         Joblogic - PPM Consolidate Contracts (move open visits to the CPO contract)
// @namespace    http://tampermonkey.net/
// @version      1.4.0
// @description  Paste pairs of PPM contracts: the one WITH the CPO, and the one WITH the visits. Open, unstarted visits are recreated on the CPO contract (assets, tasks, assignee, tags, notes, attachments, references), each copy is verified field by field, and a dated consolidation note pointing to the old contract is added to the CPO contract's description. Completed or started visits stay where they are. Originals are only deleted in a separate, confirmed step, after their copy has been re-verified; the old contract is then suspended. Collapses into the shared JL dock.
// @match        https://go.joblogic.com/PPMContract
// @match        https://go.joblogic.com/PPMContract?*
// @grant        none
// @run-at       document-idle
// @downloadURL  https://raw.githubusercontent.com/joesegal-ops/TMJSScripts/main/JL%20PPMs/ppm-consolidate-contracts.user.js
// @updateURL    https://raw.githubusercontent.com/joesegal-ops/TMJSScripts/main/JL%20PPMs/ppm-consolidate-contracts.user.js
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

    const VERSION = '1.4.0';
    const SCRIPT_ID = 'ppm-consolidate';
    const SCRIPT_LABEL = '🔀 PPM Consolidate';
    const SCRIPT_COLOR = '#7a4b1f';
    const SCRIPT_DESC = 'Paste: CPO contract <tab> visits contract. 1) Preview (read-only). 2) Copy open visits to the CPO contract and verify each one. 3) Separately, delete the verified originals. Completed/started visits are never touched.';

    // Why copies and not a real move: Joblogic has no way to re-parent a visit or a CPO. Posting another contract's
    // PPMContractId to SavePPMContractVisits or ContractPurchaseOrder/UpdateDetail returns success:true and does nothing.
    const TEST_SITE = 'Test site';
    const LEDGER_KEY = 'jl-ppm-consolidate-ledger-v1'; // { sourceJobId: { newJobId, newNumber, number, target, state } }
    const DEFAULT_NOTE = 'On {date}, the PPM was consolidated with the CPO and therefore all historic data can be found on {source}';
    const DEFAULT_CUTOFF = '2026-12-01'; // visits scheduled before this date stay on the old contract
    const READ_GAP = 250, WRITE_GAP = 1400; // stay under the Azure WAF rate limit
    const ZERO_GUID = '00000000-0000-0000-0000-000000000000';

    // What Joblogic says would be destroyed with a job (its own delete preview) and this script knows how to copy.
    // ANYTHING else on the job means the visit is held back.
    const COPYABLE = ['Note(s)', 'Attachment(s)', 'Status Audit(s)', 'PPM Contract Visit(s)', 'Job Asset(s)', 'Task(s)', 'Job Task Subtask(s)',
        'Visit(s)', 'SubContractor Job Allocation', 'Contact(s)']; // these three only under conditions — see holdReasons

    let panel, logArea, tsvInput, noteInput, cutoffInput, testOnly, previewBtn, copyBtn, deleteBtn, stopBtn, progressText;
    let running = false, plan = null, cutoff = DEFAULT_CUTOFF;

    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const norm = s => String(s == null ? '' : s).replace(/\r\n/g, '\n').trim();
    const same = (a, b) => norm(a) === norm(b);
    const blankId = v => !v || v === ZERO_GUID;

    // ---------- ledger: which original became which copy (survives a page reload) ----------
    const readLedger = () => { try { return JSON.parse(localStorage.getItem(LEDGER_KEY)) || {}; } catch (e) { return {}; } };
    function setLedger(jobId, patch) {
        const l = readLedger();
        if (patch === null) delete l[jobId]; else l[jobId] = Object.assign({}, l[jobId], patch);
        localStorage.setItem(LEDGER_KEY, JSON.stringify(l)); // let a quota error throw: without the ledger we could duplicate
    }

    // =======================================================================
    // API helpers
    // =======================================================================
    const getToken = () => (document.querySelector('input[name="__RequestVerificationToken"]') || {}).value || '';
    const hdrs = extra => Object.assign({ 'X-Requested-With': 'XMLHttpRequest', '__RequestVerificationToken': getToken() }, extra);

    // READS only: safe to repeat. Writes are sent exactly once (a WAF 403 does not prove the write failed).
    async function read(url, opts) {
        let err = '';
        for (let i = 0; i < 4; i++) {
            try {
                const r = await fetch(url, Object.assign({ credentials: 'same-origin', headers: hdrs() }, opts));
                if (r.status === 403 || r.status === 429) { err = 'HTTP ' + r.status + ' (rate limited)'; await sleep(1500 * (i + 1)); continue; }
                if (!r.ok) throw new Error('HTTP ' + r.status + ' from ' + url.split('?')[0]);
                await sleep(READ_GAP);
                return r;
            } catch (e) { err = e.message || String(e); await sleep(800 * (i + 1)); }
        }
        throw new Error(err || 'request failed');
    }
    const form = pairs => { const f = new FormData(); pairs.forEach(([k, v]) => f.append(k, v == null ? '' : v)); return f; };
    const readJson = async (url, pairs) => {
        const r = await read(url, pairs ? { method: 'POST', body: form(pairs) } : {});
        const t = await r.text();
        try { return JSON.parse(t); } catch (e) { throw new Error('unexpected reply from ' + url.split('?')[0] + ' (logged out?)'); }
    };
    async function write(url, body, headers) {
        const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: hdrs(headers), body });
        const t = await r.text();
        let j = null; try { j = JSON.parse(t); } catch (e) { /* HTML error page */ }
        await sleep(WRITE_GAP);
        return { ok: r.ok && !!j && j.success !== false, status: r.status, json: j, why: (j && (j.Message || (j.errors || []).join(', '))) || 'HTTP ' + r.status };
    }

    async function findContract(number) {
        // Tab 0 is the only one that includes expired contracts.
        const r = await read('/api/PPMContract/SearchPPMContract', {
            method: 'POST', headers: hdrs({ 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' }),
            body: new URLSearchParams({ SearchTerm: number, PageNumber: 1, PageIndex: 1, PageSize: 50, SelectedTab: 0 }).toString()
        });
        const d = await r.json();
        return ((d.AdditionalData || {}).PPMContracts || []).find(c => String(c.PPMContractNumber).toUpperCase() === number) || null;
    }
    async function getVisits(cid) {
        const ad = (await readJson('/api/Visit/GetVisits/' + cid)).AdditionalData;
        if (!ad || !Array.isArray(ad.Visits)) throw new Error('could not read the contract visits');
        return ad;
    }
    async function getCpos(cid) {
        const d = await readJson('/ContractPurchaseOrder/PurchaseOrderSearchJson', [['PPMContractId', cid], ['jobId', ''], ['searchTerm', ''],
            ['pageSize', 50], ['pageIndex', 1], ['endDate', ''], ['orderBy', 1], ['startDate', ''], ['selectedTab', 'All'], ['tagIds', ''], ['ownerIds', ''],
            ['siteIds', ''], ['POTypeIds', ''], ['POStatusIds', ''], ['raisedByIds', ''], ['completionStatusIds', ''], ['invoiceStatusIds', ''], ['depotIds', '']]);
        if (!Array.isArray(d.PurchaseOrders)) throw new Error('could not read the CPO list');
        // Never trust the server-side filter alone.
        return d.PurchaseOrders.filter(p => String(p.PPMContractId).toLowerCase() === cid.toLowerCase());
    }
    const cpoCancelled = p => p.POStatus === 2 || /cancel/i.test(p.POStatusDescription || ''); // 0 in progress, 1 sent, 2 cancelled

    // First {...} at or after index i, string-aware.
    function balanced(s, i) {
        let depth = 0, q = false;
        for (let j = i; j < s.length; j++) {
            const c = s[j];
            if (q) { if (c === '\\') j++; else if (c === '"') q = false; } else if (c === '"') q = true;
            else if (c === '{') depth++; else if (c === '}' && --depth === 0) return s.slice(i, j + 1);
        }
        return null;
    }
    async function getJob(jobId) {
        const html = await (await read('/Job/Detail/' + jobId)).text();
        const at = html.search(/ModelJob\s*=\s*\{/);
        const m = at < 0 ? null : JSON.parse(balanced(html, html.indexOf('{', at)));
        if (!m || !m.Detail || String(m.Detail.Id) !== String(jobId)) throw new Error('could not read job ' + jobId);
        return m;
    }
    // Joblogic's own delete preview: {"Note(s)":1,...}. Read-only.
    async function getContents(jobId) {
        const html = await (await read('/Job/DeleteModal?id=' + jobId)).text();
        const m = html.match(/"EntityCounts":(\{[^}]*\})/);
        const tk = new DOMParser().parseFromString(html, 'text/html').querySelector('form[action*="Job/Delete"] input[name="__RequestVerificationToken"]');
        if (!m || !tk) throw new Error('Joblogic will not allow this job to be deleted');
        return { counts: JSON.parse(m[1]), token: tk.value };
    }
    async function getNotes(jobId) {
        const all = [];
        for (let page = 1; page <= 40; page++) {
            const ad = (await readJson('/Note/GetNotes', [['KeyId', jobId], ['EntityType', 3],
                ...[3, 1, 105, 172, 2, 24, 257, 285, 286, 4, 63, 65].map((x, i) => ['NoteTypes[' + i + ']', x]),
                ['SeePublic', true], ['SeePrivate', true], ['SeePrivateAndShowOnMobile', true], ['SearchText', ''],
                ['PageIndex', page], ['PageSize', 50], ['NoteOrderBy', 1], ['TagIds', '']])).AdditionalData;
            if (!ad || !Array.isArray(ad.Notes)) throw new Error('could not read the notes');
            all.push(...ad.Notes);
            if (ad.IsLastPage || !ad.Notes.length || all.length >= ad.TotalNotes) break;
        }
        return all.filter(n => !n.IsInherited && n.EntityType !== 1 && n.EntityType !== 2); // customer (1) / site (2) notes show on every job there anyway
    }
    // The job's form rules. A new visit only gets the forms Joblogic's own rules add, so the rest are copied across.
    async function getForms(jobId) {
        const d = await readJson('/companyform/JobFormsSearch', [['jobId', jobId], ['pageIndex', 1], ['pageSize', 200], ['orderBy', 1], ['searchTerm', '']]);
        const l = d.AdditionalData && (Array.isArray(d.AdditionalData) ? d.AdditionalData : d.AdditionalData.Forms);
        if (!Array.isArray(l) || l.some(f => !f.FormUniqueGuid)) throw new Error('could not read the job forms');
        return l;
    }
    // One entry per form: Joblogic sometimes attaches the same form twice, and a second blank copy cannot be added (or matter).
    const showOn = f => (f.ShowOnRules || []).map(x => (x && typeof x === 'object' ? x.TypeId : x)).sort((a, b) => a - b).join(','); // [{TypeId:2},...] -> "2,3"
    const formKey = f => [f.FormUniqueGuid, showOn(f), !!f.IsRequired, !!f.IsRequiredOnAsset].join('|');
    const formSet = l => [...new Map(l.map(f => [f.FormUniqueGuid, formKey(f)])).values()].sort();
    async function getAssets(jobId) {
        const all = new Map();
        for (let page = 1; page <= 40; page++) {
            const l = (await readJson('/api/Asset/GetJobAssetsPaging', [['jobId', jobId], ['page', page], ['pageSize', 50], ['searchTerm', ''], ['orderBy', 'DESCRIPTION_ASC'], ['loadAllRemain', false]])).AdditionalData;
            if (!Array.isArray(l)) throw new Error('could not read the job assets');
            l.forEach(a => all.set(a.Id, a));
            if (l.length < 50) break;
        }
        return [...all.values()];
    }

    // Child/parent quotes and jobs. Joblogic's delete preview does NOT list these, so they need their own check.
    async function getRelated(jobId) {
        const html = await (await read('/Job/GetRelatedWorks?jobId=' + jobId)).text();
        const at = html.indexOf('relatedJobsModel');
        const m = at < 0 ? null : JSON.parse(balanced(html, html.indexOf('{', at)));
        if (!m || !m.RelatedJobs || !m.RelatedQuotes) throw new Error('could not read related jobs/quotes');
        const r = [];
        if (m.HasRelatedJobs || m.RelatedJobs.TotalCount) r.push('related job(s)');
        if (m.HasRelatedQuotes || m.RelatedQuotes.TotalCount) r.push('related quote(s)');
        if (m.OriginalQuote || m.OriginalJob) r.push('a parent quote/job');
        return r;
    }

    // Assigning someone to a PPM visit turns the job "Allocated" and creates a planner visit / subcontractor allocation.
    async function getPlannerVisits(jobId) {
        const ad = (await readJson('/api/Visit/GetVisitsJson?jobId=' + jobId)).AdditionalData;
        if (!ad || !Array.isArray(ad.Visits)) throw new Error('could not read the planner visits');
        return ad.Visits;
    }
    async function getAllocations(jobId) {
        const l = (await readJson('/api/SubcontractorAllocation/GetSubcontractorList?jobId=' + jobId)).AdditionalData;
        if (!Array.isArray(l)) throw new Error('could not read the subcontractor allocations');
        return l;
    }

    // Contacts on a job, and the contacts Joblogic attaches by itself to every NEW job on this site ("auto assign to job").
    // Contacts carry email/SMS alerts (Job Allocated, Job Cancelled...), so a new allocated job can notify a customer.
    async function getContacts(jobId) {
        const ad = (await readJson('/Contact/GetContactsByLevel?levelType=Job&contactLevelId=' + jobId)).AdditionalData;
        if (!ad || !Array.isArray(ad.Contacts)) throw new Error('could not read the job contacts');
        return ad.Contacts;
    }
    const autoCache = new Map();
    async function getAutoContacts(customerId, siteId) {
        const key = customerId + '/' + siteId;
        if (!autoCache.has(key)) {
            const ad = (await readJson('/Contact/GetContactsToAssignForLog?levelType=Job&customerId=' + customerId + '&siteId=' + siteId)).AdditionalData;
            if (!ad || !Array.isArray(ad.Contacts)) throw new Error('could not read the site contacts');
            autoCache.set(key, ad.Contacts.filter(c => c.AutoAssignToJob));
        }
        return autoCache.get(key);
    }
    const contactIds = l => [...new Set(l.map(c => c.ContactId))].sort().join();
    const contactName = c => [c.FirstName, c.LastName].filter(Boolean).join(' ') || c.Email || 'contact';
    const alertsOn = (c, re) => (c.Events || []).some(e => (e.IsEmailActive || e.IsSMSActive) && re.test(e.EventDisplayName || ''));

    // Everything about one visit, read live.
    async function loadVisit(v) {
        const s = { v };
        s.contents = await getContents(v.JobId);
        s.job = await getJob(v.JobId);
        s.related = await getRelated(v.JobId);
        s.planner = s.contents.counts['Visit(s)'] ? await getPlannerVisits(v.JobId) : [];
        s.allocations = s.contents.counts['SubContractor Job Allocation'] ? await getAllocations(v.JobId) : [];
        s.contacts = s.contents.counts['Contact(s)'] ? await getContacts(v.JobId) : [];
        s.autoContacts = await getAutoContacts(s.job.Customer.Id, s.job.Site.Id);
        s.notes = await getNotes(v.JobId);
        s.forms = await getForms(v.JobId);
        s.assets = s.contents.counts['Job Asset(s)'] || (v.AssetDescriptions || []).length ? await getAssets(v.JobId) : [];
        return s;
    }

    // =======================================================================
    // Rules
    // =======================================================================
    // Cheap test from the visit list: does this visit stay on the old contract?
    function stayReason(v) {
        if (v.CompletionDate) return 'completed ' + v.CompletionDate;
        if (/complete|cancel/i.test(v.JobStatusDescription || '')) return (v.JobStatusDescription || '').toLowerCase();
        if (v.JobStatusId !== 'N' && v.JobStatusId !== 'R') return 'already started (' + (v.JobStatusDescription || v.JobStatusId) + ')';
        const start = toDate(v.StartDate);
        if (!start) return 'has no readable scheduled date';
        if (start < cutoffDate()) return 'scheduled ' + v.StartDate.slice(0, 10) + ', before the ' + cutoffText() + ' cut-off';
        return '';
    }
    const cutoffDate = () => { const [y, m, d] = cutoff.split('-').map(Number); return new Date(y, m - 1, d); };
    const cutoffText = () => cutoff.split('-').reverse().join('/');
    // Full test: what stops this open visit being copied without losing something? [] = safe to copy.
    function holdReasons(s) {
        const r = [], c = s.contents.counts, d = s.job.Detail, v = s.v;
        Object.keys(c).forEach(k => { if (c[k] && COPYABLE.indexOf(k) < 0) r.push(c[k] + ' ' + k); });
        // Assigned is fine; sent, accepted or started is not.
        if ((c['Visit(s)'] || 0) !== s.planner.length || (c['SubContractor Job Allocation'] || 0) !== s.allocations.length) r.push('allocations not all readable');
        s.planner.forEach(p => { if (p.StatusId !== 1 || p.Deploy) r.push('already sent to ' + (p.EngineerName || 'an engineer') + ' (' + p.StatusDescription + ')'); });
        s.allocations.forEach(a => { if (a.Status !== 0 || a.IsDeployed || a.HasPO || a.AcceptedDate) r.push('already sent to ' + a.Subcontractor + ' (' + a.StatusDescription + (a.PONumber ? ', ' + a.PONumber : '') + ')'); });
        if (s.planner.length + s.allocations.length > 1) r.push('more than one allocation');
        if (s.planner.some(p => p.StartDate !== v.StartDate || (v.AssignType !== 1 && p.EngineerName !== v.EngineerName))) r.push('the planner slot differs from the contract visit');
        if (s.allocations.some(a => a.SubContractorId !== v.SubcontractorId || a.TargetCompletionDate || a.PriorityID)) r.push('subcontractor allocation has its own details');
        if (s.notes.some(n => n.EntityType !== 3)) r.push('notes that are not plain job notes');
        if (s.notes.some(n => n.ToDoId)) r.push('a note linked to a To-Do');
        if (s.notes.some(n => (n.HireItems || []).length)) r.push('a note with hire items');
        if ((c['Note(s)'] || 0) !== s.notes.length) r.push('notes not all readable (' + s.notes.length + ' of ' + (c['Note(s)'] || 0) + ')');
        const att = s.notes.reduce((n, x) => n + (x.Attachments || []).length, 0);
        if ((c['Attachment(s)'] || 0) !== att) r.push('attachments outside the job notes');
        if ((c['Job Asset(s)'] || 0) !== s.assets.length) r.push('assets not all readable');
        if ((c['Task(s)'] || 0) !== (v.Tasks || []).length) r.push('tasks not all readable');
        if ((v.Tasks || []).some(t => (t.Attachments || []).length)) r.push('task attachments');
        if ((v.Tasks || []).some(t => t.IsCompleted) || s.assets.some(a => a.JobAssetComplete)) r.push('tasks or assets already ticked complete');
        if (v.InvoiceId || v.CGroupInvoiceId) r.push('an invoice');
        if (v.IsFrozen || v.IsSuspended) r.push('visit is frozen/suspended');
        if ((d.SecondaryTrades || []).length) r.push('secondary trades');
        if (d.IsEscalated) r.push('escalation');
        if (d.IsEnabledMultipleCurrencies) r.push('multi-currency');
        if ((c['Contact(s)'] || 0) !== s.contacts.length) r.push('contacts not all readable');
        if (s.autoContacts.some(x => (x.AutoAssignToJob_JobTypeIds || []).length || (x.AutoAssignToJob_TradeIds || []).length)) r.push('site contacts are auto-added by trade/job type');
        else if (contactIds(s.contacts) !== contactIds(s.autoContacts)) r.push('its contacts differ from the ones Joblogic adds automatically to new jobs here');
        r.push(...s.related);
        if (d.HasParentJob || d.ParentJobId) r.push('a parent job');
        return r;
    }

    // Job-level fields carried through Job/EditDetail, and compared afterwards.
    const JOB_FIELDS = ['AssignedToUserId', 'TradeId', 'JobTypeId', 'Description', 'AppointmentDate', 'DateLogged', 'TargetCompletionDate',
        'TargetAttendanceDate', 'NextContactDate', 'JobCategoryId', 'PriorityId', 'OrderNumber', 'CustomReference', 'IsRequireApproval',
        'JobUserReferenceFieldValue', 'JobUserReferenceDropdownListValue', 'CustomerContractId', 'ProjectId', 'ProjectMilestoneId'];
    const VISIT_FIELDS = ['Description', 'StartDate', 'EstDuration', 'AssignType', 'EngineerId', 'EngineerTeamId', 'SubcontractorId', 'JobCategoryId',
        'TradeId', 'FixedPriceValue', 'FixedDuration', 'IsDateAndTimeLocked', 'AdminEnforcedLock', 'JobStatusId'];
    const tagIds = d => ((d.TagIds && d.TagIds.length ? d.TagIds : (d.Tags || []).map(t => t.Id || t)) || []).map(String).sort();
    const jobVal = (d, k) => { // Target dates live on Detail or on Dates depending on the job
        const x = d[k]; return x === ZERO_GUID || x === false || x === 0 || x === '0' ? '' : norm(x);
    };
    const copiedText = (n, number) => norm(n.NoteText) + ' (copied from ' + number + ': note by ' + (n.Author || 'unknown') + ', ' + n.DateCreated + ')';

    // Every difference between original and copy. [] = verified.
    function differences(s, t) {
        const d = [];
        VISIT_FIELDS.forEach(k => { const a = s.v[k], b = t.v[k]; if (norm(a === 0 ? '' : a) !== norm(b === 0 ? '' : b) && !(blankId(a) && blankId(b))) d.push('visit ' + k + ': "' + norm(a) + '" vs "' + norm(b) + '"'); });
        JOB_FIELDS.forEach(k => { if (jobVal(s.job.Detail, k) !== jobVal(t.job.Detail, k)) d.push('job ' + k + ': "' + norm(s.job.Detail[k]) + '" vs "' + norm(t.job.Detail[k]) + '"'); });
        if (contactIds(s.contacts) !== contactIds(t.contacts)) d.push('contacts (' + s.contacts.length + ' vs ' + t.contacts.length + ')');
        const pKey = p => [p.StartDate, p.EndDate, p.EngineerName, p.StatusId].join('|');
        if (s.planner.map(pKey).join() !== t.planner.map(pKey).join()) d.push('planner slot');
        if (s.allocations.map(a => a.SubContractorId + a.Status).join() !== t.allocations.map(a => a.SubContractorId + a.Status).join()) d.push('subcontractor allocation');
        if (tagIds(s.job.Detail).join() !== tagIds(t.job.Detail).join()) d.push('job tags');
        const aKey = a => [a.Id, norm(a.JobAssetNotes), norm(a.JobActionRequiredNotes), norm(a.JobAssetServiceTypeId), norm(a.JobAssetServiceKitId), parseInt(a.JobAssetDuration, 10) || 0,
            norm((a.JobActionFrequency || {}).Frequency), norm((a.JobActionFrequency || {}).FrequencyPeriod), (a.JobAssetServiceTypeTasks || []).length, !!a.IsMandatory].join('|');
        if (s.assets.map(aKey).sort().join('\n') !== t.assets.map(aKey).sort().join('\n')) d.push('assets (' + s.assets.length + ' vs ' + t.assets.length + ', or their details)');
        const tKey = x => [x.TaskId, norm(x.Summary), !!x.IsMandatory, (x.SubTasks || []).length].join('|');
        if ((s.v.Tasks || []).map(tKey).sort().join('\n') !== (t.v.Tasks || []).map(tKey).sort().join('\n')) d.push('tasks');
        const sf = formSet(s.forms), tf = formSet(t.forms), nameOf = k => ((s.forms.concat(t.forms)).find(f => formKey(f) === k) || {}).FormName;
        const lost = sf.filter(k => tf.indexOf(k) < 0), extra = tf.filter(k => sf.indexOf(k) < 0);
        if (lost.length || extra.length) d.push('job forms' + (lost.length ? ' missing or different: ' + lost.map(nameOf).join(', ') : '') + (extra.length ? (lost.length ? ';' : '') + ' extra on the copy: ' + extra.map(nameOf).join(', ') : ''));
        s.notes.forEach(n => {
            const hit = t.notes.find(x => same(x.NoteText, copiedText(n, s.v.JobNumber)));
            const names = x => (x.Attachments || []).map(a => a.FileName).sort().join('|');
            const tags = x => (x.Tags || []).map(a => String(a.Id || a)).sort().join('|');
            if (!hit) d.push('note "' + norm(n.NoteText).slice(0, 40) + '" missing');
            else if (names(hit) !== names(n)) d.push('attachments on note "' + norm(n.NoteText).slice(0, 40) + '"');
            else if (hit.NoteVisibility !== n.NoteVisibility) d.push('visibility of note "' + norm(n.NoteText).slice(0, 40) + '"');
            else if (tags(hit) !== tags(n)) d.push('tags on note "' + norm(n.NoteText).slice(0, 40) + '"');
            else if (!!hit.IsPinned !== !!n.IsPinned || (hit.NoteLinks || []).length !== (n.NoteLinks || []).length) d.push('pin/links on note "' + norm(n.NoteText).slice(0, 40) + '"');
        });
        return d;
    }

    // =======================================================================
    // Copying one visit
    // =======================================================================
    // Same conversion as the page's own "clone visit" + GetSubmitData.
    function buildVisit(s) {
        const v = s.v, at = v.AssignType;
        return {
            Id: crypto.randomUUID(), AssignType: at,
            EngineerId: at === 0 || at === 2 ? v.EngineerId : null, EngineerTeamId: at === 1 ? v.EngineerTeamId : null, SubcontractorId: at === 3 ? v.SubcontractorId : null,
            JobId: null, JobCategoryId: v.JobCategoryId, Description: v.Description, StartDate: v.StartDate, EstDuration: v.EstDuration, FixedPriceValue: v.FixedPriceValue,
            Appointment: v.Appointment || 0, SendEmailSMS: false, IsNew: true, Edited: true, IsDeleted: false, FixedDuration: v.FixedDuration,
            Assets: s.assets.map(a => ({
                Id: a.Id, JobAssetClassId: a.JobAssetClassId ? Number(a.JobAssetClassId) : null,
                JobActionFrequency: { Frequency: (a.JobActionFrequency || {}).Frequency || null, FrequencyPeriod: a.JobActionFrequency ? a.JobActionFrequency.FrequencyPeriod : null },
                JobAssetId: a.JobAssetId, JobAssetNotes: a.JobAssetNotes, JobActionRequiredNotes: a.JobActionRequiredNotes, JobAssetComplete: false, JobAssetCompletionDate: '',
                JobAssetServiceTypeId: a.JobAssetServiceTypeId, JobAssetDuration: parseInt(a.JobAssetDuration, 10) || 0, IsServiceTypeChanged: a.IsServiceTypeChanged,
                AssetConditionId: a.AssetConditionId, IsNew: true, Edited: false, IsDeleted: false,
                JobAssetServiceTypeTasks: (a.JobAssetServiceTypeTasks || []).map(x => Object.assign({}, x, x.IsComplete ? { IsComplete: false } : {})),
                IsMandatory: a.IsMandatory, ServiceOrder: a.ServiceOrder, LastUsedServiceOrder: a.ServiceOrder || null, JobAssetServiceKitId: a.JobAssetServiceKitId,
                JobAssetServiceKitTasks: a.JobAssetServiceKitTasks, IsServiceKitChanged: a.IsServiceKitChanged, SiteId: a.SiteId
            })),
            Tasks: (v.Tasks || []).map(x => ({
                Id: x.Id, TaskId: x.TaskId, Summary: x.Summary, SubTasks: (x.SubTasks || []).map(y => Object.assign({}, y, { Id: null, IsCompleted: false })),
                IsCompleted: false, CompletedDate: '', HandymanTaskAction: x.HandymanTaskAction, IsNew: true, IsMandatory: x.IsMandatory, IsHandymanTask: x.IsHandymanTask, Attachments: []
            })),
            LastUsedServiceOrder: v.LastUsedServiceOrder || null, TradeId: v.TradeId, TradeDescription: v.TradeDescription,
            IsDateAndTimeLocked: v.IsDateAndTimeLocked, AdminEnforcedLock: v.AdminEnforcedLock
        };
    }

    // Creates ONE visit, then identifies it as the only new job on the contract. Never re-sends the save.
    const visitBody = (target, visit) => {
        const fd = new FormData();
        fd.append('dataFile', new Blob([JSON.stringify({ PPMContractId: target.UniqueId, SiteId: target.SiteId, Visits: [visit] })], { type: 'application/json' }), 'dataFileBlob');
        return fd;
    };
    // Joblogic marks a visit Completed the moment it is CREATED with a past date, but not when an existing one is moved to a past date.
    // So a visit dated today or earlier is created two days ahead, then given its real date by setVisitDate.
    function createDate(startDate, now) {
        const d = toDate(startDate), n = now || new Date(), two = x => String(x).padStart(2, '0');
        if (d > new Date(n.getFullYear(), n.getMonth(), n.getDate())) return startDate;
        const f = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 2);
        return two(f.getDate()) + '/' + two(f.getMonth() + 1) + '/' + f.getFullYear() + startDate.slice(10);
    }
    async function setVisitDate(target, jobId, startDate) {
        const find = async () => (await getVisits(target.UniqueId)).Visits.find(x => x.JobId === jobId);
        const v = await find();
        if (!v) throw new Error('the copy is no longer on ' + target.PPMContractNumber);
        if (v.StartDate === startDate) return;
        // Empty Assets/Tasks means "no changes to them", not "remove them".
        const visit = Object.assign(buildVisit({ v, assets: [] }), { Id: v.Id, JobId: v.JobId, StartDate: startDate, IsNew: false, Tasks: [] });
        const r = await write('/api/Visit/SavePPMContractVisits', visitBody(target, visit));
        for (let i = 0; i < 10; i++) { const x = await find(); if (x && x.StartDate === startDate) return; await sleep(1500); }
        throw new Error(v.JobNumber + ' was created but its date is still ' + v.StartDate + ' instead of ' + startDate + ' (' + r.why + ')');
    }
    async function createVisit(target, s) {
        const startDate = createDate(s.v.StartDate);
        const before = new Set((await getVisits(target.UniqueId)).Visits.map(x => x.JobId));
        setLedger(s.v.JobId, { number: s.v.JobNumber, target: target.PPMContractNumber, state: 'sent', newJobId: null, newNumber: null });
        const r = await write('/api/Visit/SavePPMContractVisits', visitBody(target, Object.assign(buildVisit(s), { StartDate: startDate })));
        for (let i = 0; i < 15; i++) {
            const fresh = (await getVisits(target.UniqueId)).Visits.filter(x => x.JobId && !before.has(x.JobId));
            if (fresh.length > 1) throw new Error('more than one new visit appeared on ' + target.PPMContractNumber + ' — is someone else editing it? Check it by hand');
            if (fresh.length === 1) {
                if (!same(fresh[0].Description, s.v.Description) || fresh[0].StartDate !== startDate) throw new Error('the new visit ' + fresh[0].JobNumber + ' is not the one sent — check it by hand');
                setLedger(s.v.JobId, { state: 'created', newJobId: fresh[0].JobId, newNumber: fresh[0].JobNumber });
                return fresh[0];
            }
            if (!r.ok && r.json && i >= 2) { setLedger(s.v.JobId, null); throw new Error('Joblogic refused the new visit: ' + r.why); }
            await sleep(2000);
        }
        throw new Error('Joblogic has not shown the new visit after 30 seconds. NOT retried, to avoid a duplicate — check ' + target.PPMContractNumber + ' by hand');
    }

    // Job/EditDetail replaces the whole header, so start from the COPY's own record and overlay the original's values.
    async function copyJobDetails(s, newJobId) {
        const t = await getJob(newJobId), o = s.job.Detail, n = t.Detail;
        const g = k => (JOB_FIELDS.indexOf(k) >= 0 ? o[k] : n[k]);
        const e = [], push = (k, v) => e.push([k, v == null ? '' : String(v)]);
        push('Id', n.Id); push('AssignedToUserId', g('AssignedToUserId'));
        tagIds(o).forEach((id, i) => push('TagIds[' + i + ']', id));
        ['TradeId', 'IsRecuring', 'JobTypeId'].forEach(k => push(k, g(k)));
        push('StatusId', n.StatusId);
        ['Description', 'DateLogged', 'AppointmentDate', 'TargetCompletionDate'].forEach(k => push(k, g(k)));
        push('DateComplete', n.DateComplete);
        ['TargetAttendanceDate', 'NextContactDate'].forEach(k => push(k, g(k)));
        const fc = o.JobFaultCode || {};
        ['ReportedFaultCodeId', 'ReportedFaultCodeName', 'ReportedSubFaultCodeId', 'ReportedSubFaultCodeName', 'ActualFaultCodeId', 'ActualFaultCodeName', 'ActualSubFaultCodeId', 'ActualSubFaultCodeName']
            .forEach(k => push('JobFaultCode[' + k + ']', fc[k]));
        ['JobCategoryId', 'PriorityId', 'OrderNumber', 'CustomReference', 'IsRequireApproval', 'CompletionTimeSinceOnSite', 'JobUserReferenceFieldValue', 'JobUserReferenceDropdownListValue',
            'CustomerContractId', 'ProjectNumber', 'MilestoneId', 'ProjectMilestoneId', 'ProjectId', 'BaseCurrencyCode', 'BaseCurrencyName', 'ToCurrencyCode', 'ToCurrencyName', 'ConversionRate',
            'ExchangeRateDate', 'IsEnabledMultipleCurrencies', 'PreferredCurrencyId', 'CustomerId', 'IsAssociatedCustomer'].forEach(k => push(k, g(k)));
        const r = await write('/api/Job/EditDetail', e.map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&'), { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'Accept': 'application/json' });
        if (!r.ok) throw new Error('job details not saved on the copy: ' + r.why);
    }

    async function copyNotes(s, newJobId) {
        const have = await getNotes(newJobId);
        for (const n of s.notes) {
            const text = copiedText(n, s.v.JobNumber);
            if (have.some(x => same(x.NoteText, text))) continue; // resumed run
            const fd = form([['KeyId', newJobId], ['EntityType', 3], ['IsPinned', !!n.IsPinned], ['NoteText', text], ['NoteVisibility', n.NoteVisibility]]);
            (n.Tags || []).forEach(t => fd.append('TagIds', t.Id || t));
            (n.NoteLinks || []).forEach((l, i) => ['Url', 'Text', 'DriveType'].forEach(k => fd.append('NoteLinks[' + i + '].' + k, l[k] == null ? '' : l[k])));
            for (const a of n.Attachments || []) {
                const r = await read('/Note/DownloadAttachment?attachmentId=' + a.Id + '&isPrivate=' + !!n.IsPrivate + '&EntityType=' + n.EntityType);
                const b = await r.blob();
                if (!b.size || (/text\/html/i.test(r.headers.get('content-type') || '') && !/^\.html?$/i.test(a.Extension || ''))) throw new Error('could not download attachment ' + a.FileName);
                fd.append('files', b, a.FileName);
            }
            const r = await write('/Note/AddNote', fd);
            if (!r.ok) throw new Error('note not added to the copy: ' + r.why);
        }
    }

    async function copyForms(s, newJobId) {
        const have = await getForms(newJobId);
        for (const f of s.forms) {
            if (have.some(x => formKey(x) === formKey(f))) continue;
            const old = have.find(x => x.FormUniqueGuid === f.FormUniqueGuid);
            const rule = [['jobId', newJobId], ['showOnRules', showOn(f)], ['isRequired', String(!!f.IsRequired)]];
            let id = old && old.Id;
            if (!old) {
                const r = await write('/companyform/AddFormRuleByJobId', form(rule.concat([['formUniqueGuid', f.FormUniqueGuid]])));
                if (!r.ok) throw new Error('form "' + f.FormName + '" not added to the copy: ' + r.why);
                id = ((r.json.AdditionalData || {}).CreatedForm || {}).Id;
            }
            // Adding cannot set "Required on asset", and a form Joblogic attached itself may have other settings: change the rule.
            if (old || f.IsRequiredOnAsset) {
                if (!id) throw new Error('form "' + f.FormName + '" added, but its settings could not be set');
                const r = await write('/companyform/ChangeFormRuleById', form(rule.concat([['defaultCompanyFormId', (old && old.DefaultCompanyFormId) || ''], ['companyFormId', id], ['isRequiredOnAsset', String(!!f.IsRequiredOnAsset)]])));
                if (!r.ok) throw new Error('settings of form "' + f.FormName + '" not copied: ' + r.why);
            }
            have.push(f);
        }
    }

    async function verifyCopy(s, target, newJobId) {
        const nv = (await getVisits(target.UniqueId)).Visits.find(x => x.JobId === newJobId);
        if (!nv) return ['the copy is no longer on ' + target.PPMContractNumber];
        return differences(s, await loadVisit(nv));
    }

    // =======================================================================
    // Consolidation note on the CPO contract's description (full-header save, everything else preserved)
    // =======================================================================
    // Pull the contract's full server-side model (the JSON the detail page boots from) out of /PPMContract/Detail HTML.
    function extractContractModel(html) {
        const balanced = (s, i) => {
            let depth = 0, inStr = false, esc = false;
            for (let j = i; j < s.length; j++) {
                const ch = s[j];
                if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
                if (ch === '"') inStr = true;
                else if (ch === '{') depth++;
                else if (ch === '}') { depth--; if (!depth) return s.slice(i, j + 1); }
            }
            return null;
        };
        let idx = -1;
        while ((idx = html.indexOf('"CreateTagAllowed"', idx + 1)) >= 0) {
            let start = idx;
            for (let hop = 0; hop < 4 && start > 0; hop++) {
                let depth = 0; start--;
                for (; start >= 0; start--) { const ch = html[start]; if (ch === '}') depth++; else if (ch === '{') { if (!depth) break; depth--; } }
                if (start < 0) break;
                try {
                    const o = JSON.parse(balanced(html, start));
                    if (o && 'PlanReference' in o && 'Labour' in o && 'TagIds' in o && 'PPMSellingRateId' in o) return o;
                } catch (e) { /* not this brace */ }
            }
        }
        return null;
    }

    // Rebuild exactly what the detail page's own Save sends (serializeForm($('#editDetail')) in edit mode).
    // Verified field-for-field against the live page's serializeForm on a sample of contracts.
    function buildEditDetailParams(m, html) {
        const s = v => (v == null ? '' : String(v));
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const form = doc.querySelector('#editDetail');
        const checked = form && form.querySelector('input[name="EngineerType"][checked]');
        const today = (() => { const d = new Date(); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear(); })();
        const multi = String(!!m.IsEnabledMultipleCurrencies);
        const tagIds = (m.TagIds || []).slice();
        const p = {
            Id: s(m.Id),
            NoBillingContractValue: s(m.NoBillingContractValue),
            AssignType: s(m.AssignType),
            PlanReference: s(m.PlanReference),
            Description_area: s(m.Description),
            Description: s(m.Description),
            JobCategoryId_input: s(m.JobCategoryDescription),
            JobCategoryId: s(m.JobCategoryId),
            AccountManagerId_input: s(m.AccountManager),
            AccountManagerId: s(m.AccountManagerId),
            TagIds: tagIds,
            CustomerOrderNumber: s(m.CustomerOrderNumber),
            StartDate: s(m.StartDate),
            EndDate: s(m.EndDate),
            'jl-switch-isenabledmultiplecurrencies': multi,
            IsEnabledMultipleCurrencies: multi,
            BaseCurrencyName: s(m.BaseCurrencyName),
            BaseCurrencyCode: s(m.BaseCurrencyCode),
            ConversionRate: s(m.ConversionRate),
            'jl-select-currency': '[]',
            ToCurrencyCode: s(m.ToCurrencyCode),
            ToCurrencyName: s(m.ToCurrencyName),
            ExchangeRateDate: today, // the currency widget always posts today's date on single-currency contracts
            PreferredCurrencyId: s(m.PreferredCurrencyId),
            PPMSellingRateId_input: s(m.PPMSellingRateDescription),
            PPMSellingRateId: s(m.PPMSellingRateId),
            EngineerType: checked ? checked.value : 'Engineer',
            DefaultEngineerId_input: s(m.DefaultEngineerName),
            DefaultEngineerId: s(m.DefaultEngineerId),
            DefaultEngineerTeamId_input: s(m.DefaultEngineerTeamName),
            DefaultEngineerTeamId: s(m.DefaultEngineerTeamId),
            DefaultSubcontractorId_input: s(m.DefaultSubcontractorName),
            DefaultSubcontractorId: s(m.DefaultSubcontractorId),
            Labour: s(m.Labour), Material: s(m.Material), Overtime: s(m.Overtime), Expenses: s(m.Expenses),
            Travel: s(m.Travel), Callout: s(m.Callout), Mileage: s(m.Mileage), Subcontractor: s(m.Subcontractor)
        };
        if (!tagIds.length) delete p.TagIds; // the live form omits TagIds entirely when there are none
        return p;
    }

    // Joblogic page globals (JL_SERVICES, canonicalize) are top-level consts/functions of the page's own scripts.
    function pageGlobal(name) {
        const w = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;
        try { return w.eval('typeof ' + name + ' !== "undefined" ? ' + name + ' : null'); } catch (e) { return null; }
    }

    async function loadContractModel(cid) {
        const r = await read('/PPMContract/Detail/' + cid);
        if (!r.ok) throw new Error('contract page HTTP ' + r.status);
        const html = await r.text();
        const m = extractContractModel(html);
        if (!m) throw new Error('could not read the contract details from its page');
        if (String(m.Id || '').toLowerCase() !== cid.toLowerCase()) throw new Error('contract page returned a different contract');
        return { m, html };
    }

    // Fields that must be identical before vs after a save (everything we post except what we meant to change).
    const UNCHANGED_FIELDS = ['PlanReference', 'JobCategoryId', 'AccountManagerId', 'CustomerOrderNumber', 'StartDate', 'EndDate',
        'PPMSellingRateId', 'AssignType', 'NoBillingContractValue', 'BaseCurrencyCode', 'PreferredCurrencyId',
        'DefaultEngineerId', 'DefaultEngineerTeamId', 'DefaultSubcontractorId',
        'Labour', 'Material', 'Overtime', 'Expenses', 'Travel', 'Callout', 'Mileage', 'Subcontractor'];


    const ordinal = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
    const noteText = source => {
        const d = new Date();
        return norm(noteInput.value || DEFAULT_NOTE).replace(/\{date\}/g, ordinal(d.getDate()) + ' ' + d.toLocaleString('en-GB', { month: 'short' })).replace(/\{source\}/g, source);
    };
    // Description with the note for this source contract. A dated note already there is kept whatever its date (a later run must not
    // re-date or repeat it); the short v1.1.0 wording is replaced; otherwise the note goes at the end.
    function withNote(description, source, text) {
        const d = norm(description), lines = d.split('\n');
        if (d.indexOf(text) >= 0 || lines.some(l => /the PPM was consolidated with the CPO/i.test(l) && l.indexOf(source) >= 0)) return d;
        const short = 'Historic data in ' + source;
        if (lines.some(l => l.trim() === short)) return lines.map(l => l.trim() === short ? text : l).join('\n');
        return (d ? d + '\n\n' : '') + text;
    }

    async function addDescriptionNote(target, source) {
        const { m, html } = await loadContractModel(target.UniqueId);
        const description = withNote(m.Description, source, noteText(source));
        if (same(m.Description, description)) return 'already there';
        if (m.IsCancelled || m.EditPPMContractAllowed === false || m.IsEnabledMultipleCurrencies) throw new Error('this contract cannot be edited by the script (cancelled, locked or multi-currency)');
        const params = Object.assign(buildEditDetailParams(m, html), { Description: description, Description_area: description });
        const fd = new FormData();
        Object.keys(params).forEach(k => { if (Array.isArray(params[k])) params[k].forEach((x, i) => fd.append(k + '[' + i + ']', x)); else fd.append(k, params[k]); });
        const r = await write('/api/PPMContract/EditDetail', fd);
        if (!r.ok) throw new Error('description not saved: ' + r.why);
        const after = (await loadContractModel(target.UniqueId)).m;
        if (!same(after.Description, description)) throw new Error('Joblogic said saved, but the description did not change');
        const moved = UNCHANGED_FIELDS.filter(k => !same(m[k], after[k]));
        if ((m.TagIds || []).slice().sort().join() !== (after.TagIds || []).slice().sort().join()) moved.push('TagIds');
        if (moved.length) throw new Error('WARNING: other contract fields changed too: ' + moved.join(', ') + ' — check ' + target.PPMContractNumber);
        return 'added';
    }

    // =======================================================================
    // Suspending the old contract. Joblogic hides its own Suspend button once every visit is complete, but the action still works.
    // Suspending freezes new jobs, open POs and draft invoices on the contract. "Reactivate PPM Contract" undoes it.
    // =======================================================================
    async function getFreezeList(cid) {
        const d = (await readJson('/api/PPMContract/ComponentsForSuspend/' + cid)).AdditionalData;
        if (!d || String(d.UniqueId).toLowerCase() !== cid.toLowerCase()) throw new Error('could not read what suspending would freeze');
        const names = (l, k) => (l || []).map(x => x[k] || '?');
        return { jobs: names(d.Jobs, 'JobNumber'), pos: names(d.PurchaseOrders, 'PONumber'), invoices: names(d.PPMInvoices, 'InvoiceNumber').concat(names(d.JobInvoices, 'InvoiceNumber')) };
    }
    const freezeText = f => [f.pos.length ? f.pos.length + ' PO(s): ' + f.pos.slice(0, 5).join(', ') + (f.pos.length > 5 ? '…' : '') : '', f.invoices.length ? f.invoices.length + ' draft invoice(s)' : ''].filter(Boolean).join(' and ');
    const isClosed = v => !!v.CompletionDate || /complete|cancel/i.test(v.JobStatusDescription || '');

    async function suspendSource(pl) {
        const before = (await getVisits(pl.source.UniqueId)).Visits, open = before.filter(v => !isClosed(v));
        // Open visits may stay on it, but only the ones shown in the preview and the confirm box.
        const surprise = open.filter(v => !pl.openLeft.some(o => o.JobId === v.JobId));
        if (surprise.length) throw new Error('not suspended, it has open visits the preview did not show as staying: ' + surprise.map(v => v.JobNumber).join(', '));
        const now = freezeText(await getFreezeList(pl.source.UniqueId));
        if (now !== freezeText(pl.freeze)) throw new Error('not suspended, what it would freeze has changed since the preview (' + (now || 'nothing') + ') — run Preview again');
        await addDescriptionNote(pl.target, pl.p.source); // never suspend without the pointer on the CPO contract
        const r = await write('/api/PPMContract/Suspend/' + pl.source.UniqueId, JSON.stringify({ SuspendedReason: 'Consolidated into ' + pl.p.target }), { 'Content-Type': 'application/json; charset=UTF-8' });
        let c = null;
        for (let i = 0; i < 4; i++) { c = await findContract(pl.p.source); if (c && c.IsSuspended) break; await sleep(1500); }
        if (!c || !c.IsSuspended) throw new Error('Joblogic did not suspend it (' + r.why + ')');
        const key = l => l.map(v => v.JobNumber + (isClosed(v) ? v.JobStatusDescription + v.CompletionDate : '')).sort().join(); // open ones may show as frozen
        if (key((await getVisits(pl.source.UniqueId)).Visits) !== key(before)) throw new Error('suspended, but its visits changed — check ' + pl.p.source);
    }

    // =======================================================================
    // Planning
    // =======================================================================
    // "PM0000579 <tab> PM0000628" -> { target, source }. The order matters: CPO contract first.
    function parsePairs(text) {
        const pairs = [], bad = [];
        text.split(/\r?\n/).forEach((raw, i) => {
            if (!raw.trim()) return;
            const n = (raw.match(/PM\s*\d{4,}/gi) || []).map(x => x.replace(/\s+/g, '').toUpperCase());
            if (!n.length) { if (i > 0) bad.push('line ' + (i + 1) + ': no contract numbers'); return; } // line 1 may be a header
            if (n.length !== 2 || n[0] === n[1]) { bad.push('line ' + (i + 1) + ': needs exactly two different contract numbers'); return; }
            if (pairs.some(p => p.target === n[0] && p.source === n[1])) return;
            pairs.push({ target: n[0], source: n[1] });
        });
        pairs.forEach(p => { // a contract being emptied must not also be filled, or be emptied twice
            if (pairs.some(q => q !== p && (q.source === p.source || q.target === p.source))) bad.push(p.source + ' appears in more than one row as the visits contract, or as both kinds');
        });
        return { pairs, bad: [...new Set(bad)] };
    }

    async function planPair(p) {
        const out = { p, block: [], warn: [], stay: [], hold: [], copy: [], done: [] };
        const target = await findContract(p.target), source = await findContract(p.source);
        if (!target) out.block.push(p.target + ' not found');
        if (!source) out.block.push(p.source + ' not found');
        if (out.block.length) return out;
        out.target = target; out.source = source;
        if (target.SiteId !== source.SiteId) out.block.push('different sites: ' + target.SiteName + ' / ' + source.SiteName);
        if (target.CustomerId !== source.CustomerId) out.block.push('different customers: ' + target.CustomerName + ' / ' + source.CustomerName);
        [target, source].forEach(c => { if (c.IsCancelled) out.block.push(c.PPMContractNumber + ' is cancelled'); if (c.IsSuspended) out.block.push(c.PPMContractNumber + (c === source ? ' is already suspended — nothing left to do' : ' is suspended')); });

        const live = l => l.filter(x => !cpoCancelled(x));
        const tc = live(await getCpos(target.UniqueId)), sc = live(await getCpos(source.UniqueId));
        if (!tc.length) out.block.push(p.target + ' has no live CPO' + (sc.length ? ' — but ' + p.source + ' does. Are the two columns the wrong way round?' : ''));
        else if (sc.length) out.block.push('both contracts have a CPO (' + tc.concat(sc).map(x => x.PONumber).join(', ') + ') — decide by hand');
        out.cpos = tc.map(x => x.PONumber);
        if (out.block.length) return out;

        const sv = await getVisits(source.UniqueId), tv = await getVisits(target.UniqueId);
        if (sv.IsSaveVisitsInprogress || tv.IsSaveVisitsInprogress) { out.block.push('Joblogic is still saving visits on one of these contracts — try again shortly'); return out; }
        const bill = x => (x.VisitTemplate || {}).BillingType;
        if (bill(sv) !== bill(tv)) { out.block.push('the two contracts are billed differently, so visit values would not carry over'); return out; }

        const ledger = readLedger(), end = toDate(target.EndDate);
        let late = 0;
        for (const v of sv.Visits) {
            if (!running) throw new Error('stopped');
            const stay = stayReason(v);
            const led = ledger[v.JobId];
            if (stay) {
                out.stay.push({ v, why: stay, led });
                if (led && !isClosed(v)) out.warn.push(v.JobNumber + ' stays, but an earlier run already copied it' + (led.newNumber ? ' to ' + led.newNumber : '') + ', so it may now be on both contracts');
                continue;
            }
            setProgress('Reading ' + v.JobNumber + '…');
            const s = await loadVisit(v), holds = holdReasons(s);
            if (holds.length) { out.hold.push({ v, why: holds.join('; ') }); continue; }
            if (led && led.target !== p.target) { out.hold.push({ v, why: 'was already copied to ' + led.target + ' (' + led.newNumber + ')' }); continue; }
            if (led && led.state === 'sent') {
                out.hold.push({ v, why: 'an earlier run sent this copy but could not confirm it — look for a duplicate on ' + p.target + ', then use "Forget history"' }); continue;
            }
            if (led) {
                const exists = tv.Visits.some(x => x.JobId === led.newJobId);
                if (!exists) { out.hold.push({ v, why: 'its earlier copy ' + led.newNumber + ' has since gone from ' + p.target + ' — check, then use "Forget history"' }); continue; }
                const diff = await verifyCopy(s, target, led.newJobId);
                out.done.push({ v, s, led, diff }); continue;
            }
            const twin = tv.Visits.find(x => x.StartDate === v.StartDate && same(x.Description, v.Description) && !Object.values(ledger).some(l => l.newJobId === x.JobId));
            if (twin) { out.hold.push({ v, why: twin.JobNumber + ' already has the same date and description — possible duplicate' }); continue; }
            if (end && toDate(v.StartDate) > end) late++;
            out.copy.push({ v, s });
        }
        out.openLeft = out.stay.concat(out.hold).map(x => x.v).filter(v => !isClosed(v));
        out.freeze = await getFreezeList(source.UniqueId);
        if (freezeText(out.freeze)) out.warn.push('suspending ' + p.source + ' will freeze ' + freezeText(out.freeze));
        out.alerts = [...new Set(out.copy.filter(({ v }) => v.JobStatusId === 'R').flatMap(({ s }) => s.autoContacts.filter(c => alertsOn(c, /allocated/i)).map(contactName)))];
        if (out.alerts.length) out.warn.push('creating the assigned visits may send a "Job Allocated" alert to: ' + out.alerts.join(', '));
        if (late) out.warn.push(late + ' visit(s) fall after ' + p.target + '\'s end date (' + target.EndDate + '). Joblogic accepts them; extend the contract if needed.');
        return out;
    }
    const toDate = s => { const m = String(s || '').match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? new Date(+m[3], m[2] - 1, +m[1]) : null; };
    const allowed = pl => !testOnly.checked || ((pl.source || {}).SiteName === TEST_SITE && (pl.target || {}).SiteName === TEST_SITE);
    const who = v => v.SubcontractorName || v.EngineerTeamName || v.EngineerName || 'unassigned';

    async function preview() {
        const { pairs, bad } = parsePairs(tsvInput.value);
        if (!pairs.length || bad.length) { alert(bad.length ? bad.join('\n') : 'Paste at least one row: CPO contract, then visits contract.'); return; }
        if (!cutoff) { alert('Set the cut-off date first.'); return; }
        plan = null; autoCache.clear();
        await job('PREVIEW — nothing is changed — moving visits scheduled on or after ' + cutoffText(), async () => {
            const plans = [];
            for (const p of pairs) {
                if (!running) break;
                setProgress('Checking ' + p.target + ' ← ' + p.source);
                let pl;
                try { pl = await planPair(p); } catch (e) { pl = { p, block: [e.message || String(e)], warn: [], stay: [], hold: [], copy: [], done: [] }; }
                plans.push(pl); showPlan(pl);
            }
            if (!running) { log('Stopped — run Preview again.', '#f55'); return; }
            plan = plans;
        });
        refreshButtons();
        if (plan) setProgress('Preview ready: ' + total('copy') + ' to copy, ' + total('hold') + ' held back, ' + deletable().length + ' original(s) ready to delete, ' + suspendable().length + ' contract(s) ready to suspend.');
    }
    const total = k => (plan || []).filter(p => !p.block.length).reduce((n, p) => n + p[k].length, 0);
    // Nothing left on it that still has to move. Open visits that stay (cut-off, held back) do not stop it: they are frozen with it.
    const canSuspend = pl => !pl.block.length && !pl.copy.length && pl.done.every(d => !d.diff.length);
    const suspendable = () => (plan || []).filter(p => allowed(p) && canSuspend(p));
    const deletable = () => (plan || []).filter(p => !p.block.length && allowed(p)).reduce((l, p) => l.concat(p.done.filter(d => !d.diff.length).map(d => ({ pl: p, d }))), []);

    function showPlan(pl) {
        log('');
        log('▸ ' + pl.p.target + (pl.cpos && pl.cpos.length ? ' (' + pl.cpos.join(', ') + ')' : '') + '  ←  ' + pl.p.source + (pl.source ? '   ' + pl.source.SiteName : ''), '#fff');
        if (pl.block.length) { pl.block.forEach(b => log('   ✗ ' + b, '#f55')); return; }
        if (!allowed(pl)) log('   🔒 not on "' + TEST_SITE + '": untick "Test site only" to run this for real', '#fb0');
        pl.warn.forEach(w => log('   ⚠ ' + w, '#fb0'));
        pl.copy.forEach(({ v, s }) => log('   → copy   ' + v.JobNumber + '  ' + v.StartDate.slice(0, 10) + '  ' + who(v) + '  · ' + s.assets.length + ' assets, ' + (v.Tasks || []).length + ' tasks, ' + s.notes.length + ' notes, ' + tagIds(s.job.Detail).length + ' tags', '#9f9'));
        pl.done.forEach(({ v, led, diff }) => log('   ' + (diff.length ? '✗ copied but NOT matching  ' : '✓ already copied  ') + v.JobNumber + ' → ' + led.newNumber + (diff.length ? '\n       ' + diff.join('\n       ') : '  (original can be deleted)'), diff.length ? '#f55' : '#0fa'));
        pl.hold.forEach(({ v, why }) => log('   ✋ held   ' + v.JobNumber + '  ' + v.StartDate.slice(0, 10) + '  — ' + why, '#fb0'));
        pl.stay.forEach(({ v, why }) => log('   · stays  ' + v.JobNumber + '  — ' + why, isClosed(v) ? '#888' : '#fb0'));
        log(canSuspend(pl) ? '   ⏸ ' + pl.p.source + ' is ready to suspend (step 3)' : '   ⏸ ' + pl.p.source + ' will be suspended in step 3, once its visits are copied', '#7cf');
        if (pl.openLeft.length) log('   ⚠ ' + pl.openLeft.length + ' open visit(s) will be left on it and frozen: ' + pl.openLeft.map(v => v.JobNumber).join(', '), '#fb0');
    }

    // =======================================================================
    // Step 2: copy + verify + description note
    // =======================================================================
    async function copyAll() {
        const todo = (plan || []).filter(p => !p.block.length && allowed(p) && (p.copy.length || p.done.length));
        const n = todo.reduce((x, p) => x + p.copy.length, 0), redo = todo.reduce((x, p) => x + p.done.filter(d => d.diff.length).length, 0);
        if (!n && !redo) return;
        if (!confirm('Copy ' + n + ' visit(s)' + (redo ? ' and repair ' + redo + ' earlier copy/copies' : '') + ' across ' + todo.length + ' contract pair(s)?\n\nThe originals are NOT deleted in this step.')) return;
        const alerts = [...new Set(todo.filter(p => p.copy.length).flatMap(p => p.alerts || []))];
        if (alerts.length && !confirm('These contacts have "Job Allocated" alerts switched on, and may be emailed about the new visits:\n\n' + alerts.join('\n') + '\n\nContinue anyway? To avoid it, press Cancel and switch the alert off on the site contact first.')) return;
        let ok = 0, bad = 0;
        await job('COPYING', async () => {
            for (const pl of todo) {
                log(''); log('▸ ' + pl.p.target + '  ←  ' + pl.p.source, '#fff');
                let copied = pl.done.length, unsure = false;
                const items = pl.copy.map(c => c.v.JobId).concat(pl.done.filter(d => d.diff.length).map(d => d.v.JobId));
                for (const jobId of items) {
                    if (!running) break;
                    let label = String(jobId);
                    try {
                        // Re-read: the original may have been started or edited since the preview.
                        const v = (await getVisits(pl.source.UniqueId)).Visits.find(x => x.JobId === jobId);
                        if (!v) throw new Error('no longer on ' + pl.p.source);
                        label = v.JobNumber; setProgress('Copying ' + label);
                        const stay = stayReason(v); if (stay) throw new Error('now ' + stay + ' — left alone');
                        const s = await loadVisit(v), holds = holdReasons(s);
                        if (holds.length) throw new Error('held back: ' + holds.join('; '));
                        const led = readLedger()[jobId];
                        let nv = led && led.newJobId ? { JobId: led.newJobId, JobNumber: led.newNumber } : null;
                        if (!nv) { try { nv = await createVisit(pl.target, s); } catch (e) { unsure = true; throw e; } }
                        copied++;
                        await setVisitDate(pl.target, nv.JobId, s.v.StartDate);
                        await copyJobDetails(s, nv.JobId);
                        await copyNotes(s, nv.JobId);
                        await copyForms(s, nv.JobId);
                        const diff = await verifyCopy(s, pl.target, nv.JobId);
                        if (diff.length) throw new Error('copied to ' + nv.JobNumber + ' but it does not match, so the original is kept:\n       ' + diff.join('\n       '));
                        ok++; log('   ✓ ' + label + ' → ' + nv.JobNumber + '  verified', '#0fa');
                    } catch (e) {
                        bad++; log('   ✗ ' + label + ' — ' + (e.message || e), '#f55');
                        if (unsure) { log('   Stopping this pair.', '#f55'); break; }
                    }
                }
                if (copied && running) {
                    try { log('   ✓ description note ' + (await addDescriptionNote(pl.target, pl.p.source)), '#0fa'); }
                    catch (e) { bad++; log('   ✗ description note — ' + (e.message || e), '#f55'); }
                }
            }
            log(''); log('Copied and verified: ' + ok + '   Problems: ' + bad, bad ? '#fb0' : '#0fa');
            log('The originals are still there. Run Preview again to re-check the copies, then "Delete originals".', '#0af');
        });
        plan = null; refreshButtons();
        setProgress('Copied ' + ok + ', problems ' + bad + '. Run Preview again before deleting originals.');
    }

    // =======================================================================
    // Step 3: delete originals whose copy is verified, checked again immediately before each delete
    // =======================================================================
    async function deleteAll() {
        const list = deletable(), susp = suspendable();
        if (!list.length && !susp.length) return;
        if (list.length && !confirm('PERMANENTLY DELETE ' + list.length + ' original visit(s)? This cannot be undone.\n\n' + list.slice(0, 25).map(({ d }) => d.v.JobNumber + '  (copy: ' + d.led.newNumber + ')').join('\n') + (list.length > 25 ? '\n… and ' + (list.length - 25) + ' more' : '') +
            (list.some(({ d }) => d.s.contacts.some(c => alertsOn(c, /cancel/i))) ? '\n\nNote: some have contacts with "Job Cancelled" alerts on. Whether a delete triggers one is not known.' : ''))) return;
        if (susp.length && !confirm('SUSPEND ' + susp.length + ' old contract(s)' + (list.length ? ' once their originals are deleted' : '') + '?\n\n' +
            susp.map(p => p.p.source + '  (into ' + p.p.target + ')' + (freezeText(p.freeze) ? ' — freezes ' + freezeText(p.freeze) : '') +
                (p.openLeft.length ? '\n     ⚠ ' + p.openLeft.length + ' OPEN visit(s) left on it: ' + p.openLeft.slice(0, 12).map(v => v.JobNumber + ' (' + v.StartDate.slice(0, 10) + ')').join(', ') + (p.openLeft.length > 12 ? '…' : '') : '')).join('\n') + '\n\nThis can be undone with "Reactivate PPM Contract", but that puts frozen jobs back as New Job and asks for a new start date.')) return;
        let ok = 0, bad = 0, paused = 0;
        const failed = new Set();
        await job('DELETING ORIGINALS AND SUSPENDING', async () => {
            for (const { pl, d } of list) {
                if (!running) break;
                const id = d.v.JobId, number = d.v.JobNumber;
                setProgress('Deleting ' + number);
                try {
                    const v = (await getVisits(pl.source.UniqueId)).Visits.find(x => x.JobId === id);
                    if (!v || v.JobNumber !== number) throw new Error('not found on ' + pl.p.source);
                    const stay = stayReason(v); if (stay) throw new Error('now ' + stay + ' — kept');
                    const s = await loadVisit(v), holds = holdReasons(s);
                    if (holds.length) throw new Error('kept: ' + holds.join('; '));
                    const diff = await verifyCopy(s, pl.target, d.led.newJobId);
                    if (diff.length) throw new Error('kept, the copy no longer matches: ' + diff.join('; '));
                    const r = await write('/api/Job/Delete', new URLSearchParams({ Id: id, __RequestVerificationToken: s.contents.token }), { '__RequestVerificationToken': s.contents.token });
                    let gone = false;
                    for (let i = 0; i < 5 && !gone; i++) { gone = !(await getVisits(pl.source.UniqueId)).Visits.some(x => x.JobId === id); if (!gone) await sleep(1500); }
                    if (!gone) throw new Error('still there after the delete (' + r.why + ')');
                    setLedger(id, null);
                    ok++; log('   ✓ deleted ' + number + '  (now ' + d.led.newNumber + ')', '#0fa');
                } catch (e) { bad++; failed.add(pl); log('   ✗ ' + number + ' — ' + (e.message || e), '#f55'); }
            }
            for (const pl of susp) {
                if (!running) break;
                if (failed.has(pl)) { log('   ✋ ' + pl.p.source + ' not suspended, because an original was kept', '#fb0'); continue; }
                setProgress('Suspending ' + pl.p.source);
                try { await suspendSource(pl); paused++; log('   ✓ suspended ' + pl.p.source + '  (historic data noted on ' + pl.p.target + ')', '#0fa'); }
                catch (e) { bad++; log('   ✗ ' + pl.p.source + ' — ' + (e.message || e), '#f55'); }
            }
            log(''); log('Deleted: ' + ok + '   Suspended: ' + paused + '   Problems: ' + bad, bad ? '#fb0' : '#0fa');
        });
        plan = null; refreshButtons();
        setProgress('Deleted ' + ok + ', suspended ' + paused + ', problems ' + bad + '.');
    }

    // =======================================================================
    // UI
    // =======================================================================
    function log(msg, color) {
        const l = document.createElement('div');
        l.style.color = color || '#ccc'; l.textContent = msg || ' ';
        logArea.appendChild(l); logArea.scrollTop = logArea.scrollHeight;
    }
    const setProgress = m => { progressText.textContent = m; };
    const enable = (b, on) => { b.disabled = !on; b.style.opacity = on ? '1' : '0.45'; };
    function refreshButtons() {
        enable(previewBtn, !running);
        tsvInput.disabled = noteInput.disabled = cutoffInput.disabled = testOnly.disabled = running;
        const usable = (plan || []).filter(p => !p.block.length && allowed(p));
        enable(copyBtn, !running && usable.some(p => p.copy.length || p.done.some(d => d.diff.length)));
        enable(deleteBtn, !running && (deletable().length > 0 || suspendable().length > 0));
        deleteBtn.textContent = '3. Delete originals' + (deletable().length ? ' (' + deletable().length + ')' : '') + ' + suspend' + (suspendable().length ? ' (' + suspendable().length + ')' : '');
        stopBtn.style.display = running ? 'inline-block' : 'none';
    }
    async function job(title, fn) {
        if (running) return;
        running = true; refreshButtons();
        logArea.innerHTML = ''; log('=== ' + title + ' ===', '#ff0');
        const warn = e => { e.preventDefault(); e.returnValue = ''; };
        window.addEventListener('beforeunload', warn);
        try { await fn(); } catch (e) { log('✗ ' + (e.message || e), '#f55'); }
        window.removeEventListener('beforeunload', warn);
        running = false; refreshButtons();
    }
    function mkBtn(text, bg, fn) {
        const b = document.createElement('button');
        b.textContent = text; b.style.cssText = 'background:' + bg + ';color:#fff;border:none;padding:8px 12px;border-radius:4px;cursor:pointer;font-family:monospace;font-size:12px;';
        b.addEventListener('click', fn); return b;
    }
    function forgetHistory() {
        const nums = parsePairs(tsvInput.value).pairs.map(p => p.source), l = readLedger();
        const hit = Object.keys(l).filter(k => nums.some(n => String(l[k].number).indexOf(n + '/') === 0));
        if (!hit.length) { alert('No remembered copies for the contracts in the box.'); return; }
        if (!confirm('Forget that these were already copied?\n\n' + hit.map(k => l[k].number + ' → ' + (l[k].newNumber || 'unconfirmed')).join('\n') + '\n\nOnly do this after checking the CPO contract for duplicates.')) return;
        hit.forEach(k => setLedger(k, null)); plan = null; refreshButtons(); setProgress('Forgotten. Run Preview again.');
    }
    function createUI() {
        if (document.getElementById('jl-ppmcons-panel')) return;
        panel = document.createElement('div'); panel.id = 'jl-ppmcons-panel';
        const c = document.createElement('div');
        c.style.cssText = 'position:fixed;top:10px;right:10px;z-index:99999;background:#1a1a2e;color:#eee;border-radius:8px;padding:16px;width:680px;max-width:calc(100vw - 52px);max-height:90vh;display:flex;flex-direction:column;font-family:monospace;font-size:12px;box-shadow:0 4px 20px rgba(0,0,0,0.5);';
        const head = document.createElement('div'); head.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;';
        const title = document.createElement('strong'); title.style.fontSize = '14px'; title.textContent = 'PPM Consolidate v' + VERSION;
        const x = mkBtn('✕', 'none', () => { panel.style.display = 'none'; }); head.append(title, x);

        const rules = document.createElement('div');
        rules.style.cssText = 'background:#2a1f14;border-left:3px solid ' + SCRIPT_COLOR + ';border-radius:4px;padding:8px 10px;margin-bottom:8px;line-height:1.5;color:#ecd9c6;';
        rules.innerHTML = 'One row per pair: <b>contract WITH the CPO</b> [tab] <b>contract WITH the visits</b><br>' +
            '• Open visits move with their notes, assets, tasks and job forms, including ones assigned but not yet sent. Completed, sent or started visits stay, and so do any scheduled before the cut-off date.<br>• A visit holding anything that cannot be copied is held back and the reason shown.<br>' +
            '• The old contract is suspended in step 3, even if open visits stay on it. Those are listed first.<br>• Copies show you as the creator; notes keep the original author and time in their text.';
        tsvInput = document.createElement('textarea'); tsvInput.rows = 4; tsvInput.placeholder = 'PM0000579\tPM0000628';
        noteInput = document.createElement('textarea'); noteInput.rows = 2; noteInput.value = DEFAULT_NOTE;
        [tsvInput, noteInput].forEach(t => { t.style.cssText = 'width:100%;box-sizing:border-box;background:#0a0a1a;color:#eee;border:1px solid #555;border-radius:4px;padding:8px;font-family:monospace;font-size:12px;resize:vertical;margin-bottom:8px;'; });
        tsvInput.addEventListener('input', () => { plan = null; refreshButtons(); });
        const lab = t => { const l = document.createElement('div'); l.style.cssText = 'color:#aaa;margin-bottom:4px;'; l.textContent = t; return l; };
        const tl = document.createElement('label'); tl.style.cssText = 'display:block;margin-bottom:8px;color:#fb0;cursor:pointer;';
        testOnly = document.createElement('input'); testOnly.type = 'checkbox'; testOnly.checked = true; testOnly.style.marginRight = '6px';
        testOnly.addEventListener('change', refreshButtons);
        tl.append(testOnly, document.createTextNode('Test site only (live contracts can be previewed but not changed)'));

        const cl = document.createElement('label'); cl.style.cssText = 'display:block;margin-bottom:8px;color:#aaa;';
        cutoffInput = document.createElement('input'); cutoffInput.type = 'date'; cutoffInput.value = DEFAULT_CUTOFF;
        cutoffInput.style.cssText = 'background:#0a0a1a;color:#eee;color-scheme:dark;border:1px solid #555;border-radius:4px;padding:4px 6px;margin-left:6px;font-family:monospace;font-size:12px;';
        cutoffInput.addEventListener('input', () => { cutoff = cutoffInput.value; plan = null; refreshButtons(); setProgress('Cut-off changed. Run Preview again.'); });
        cl.append(document.createTextNode('Only move visits scheduled on or after:'), cutoffInput);

        const controls = document.createElement('div'); controls.style.cssText = 'display:flex;gap:8px;align-items:center;margin-bottom:8px;flex-wrap:wrap;';
        previewBtn = mkBtn('1. Preview', '#08a', preview); copyBtn = mkBtn('2. Copy visits', '#1f7a5c', copyAll); deleteBtn = mkBtn('3. Delete originals + suspend', '#a22', deleteAll);
        stopBtn = mkBtn('Stop', '#555', () => { running = false; setProgress('Stopping after the current visit…'); });
        controls.append(previewBtn, copyBtn, deleteBtn, stopBtn, mkBtn('Forget history', '#333', forgetHistory));
        progressText = document.createElement('div'); progressText.style.cssText = 'color:#0fa;margin-bottom:6px;'; progressText.textContent = 'Paste rows, then Preview.';
        logArea = document.createElement('div'); logArea.style.cssText = 'flex:1;min-height:80px;overflow:auto;background:#0a0a1a;padding:8px;border-radius:4px;white-space:pre-wrap;word-break:break-word;';
        c.append(head, rules, lab('Contract pairs:'), tsvInput, lab('Note added to the CPO contract\'s description:'), noteInput, cl, tl, controls, progressText, logArea);
        panel.appendChild(c); document.body.appendChild(panel);
        refreshButtons();
        jlRegisterPanel(panel, SCRIPT_ID, SCRIPT_LABEL, SCRIPT_COLOR, SCRIPT_DESC);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', createUI); else createUI();
})();
