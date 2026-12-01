// protocolMaster.js — the treatment protocols, editable inside KuBi.
//
// The protocols ship with KuBi (protocolSheet.js, the owner's sheet). The
// clinic can change them on Management > Protocols. What it changes is
// saved to the "KuBi Protocols" tab of the KuBi sheet — one row per
// treatment that was edited or approved — so every terminal checks the
// same thing. A treatment nobody has changed uses the built-in one.
//
// THREE RULES
//   1. Drafting and approving are different jobs. The owner, the clinic
//      manager and the lead dentist may change a protocol; only a dentist
//      may approve one. The sheet says "treating dentist must review and
//      approve".
//   2. Any change sends an approved protocol back to draft. An approval is
//      of a version; a protocol changed after it is not what was approved.
//   3. A save names the version it started from. If another terminal saved
//      first, the save is refused and the newer protocol is shown — never
//      silently overwritten.
//
// Kept in memory, read from the sheet — never browser storage.

window.KuBi = window.KuBi || {};

window.KuBi.PROTOCOL_EDIT_ROLES = ['owner_admin', 'clinic_manager', 'lead_dentist'];
window.KuBi.PROTOCOL_APPROVE_ROLES = ['lead_dentist', 'associate_dentist'];
window.KuBi.PROTOCOL_PARTS = ['room', 'treatment', 'after', 'incomplete'];

window.KuBi.mayEditProtocols = function (roleId) {
  return window.KuBi.PROTOCOL_EDIT_ROLES.indexOf(roleId) !== -1;
};
window.KuBi.mayApproveProtocols = function (roleId) {
  return window.KuBi.PROTOCOL_APPROVE_ROLES.indexOf(roleId) !== -1;
};

function _pmClone(x) { return JSON.parse(JSON.stringify(x)); }
function _pmText(raw) { return String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim(); }

/**
 * One change to a treatment's sittings. Pure: returns the new sittings, or
 * { error } in words a person can act on.
 *
 *   { kind: 'addLine',    sitting, part, text }
 *   { kind: 'editLine',   sitting, part, index, text }
 *   { kind: 'moveLine',   sitting, part, index, dir: -1 | 1 }
 *   { kind: 'removeLine', sitting, part, index }
 *   { kind: 'addSitting', label }
 *   { kind: 'renameSitting', sitting, label }
 *   { kind: 'moveSitting',   sitting, dir }
 *   { kind: 'removeSitting', sitting }
 */
window.KuBi.protocolEdit = function (sittings, e) {
  const out = _pmClone(sittings || []);
  const s = out[e.sitting];
  const needSitting = ['addLine', 'editLine', 'moveLine', 'removeLine', 'renameSitting', 'moveSitting', 'removeSitting'];
  if (needSitting.indexOf(e.kind) !== -1 && !s) return { error: 'That sitting is no longer in this protocol.' };
  if (e.part !== undefined && window.KuBi.PROTOCOL_PARTS.indexOf(e.part) === -1) return { error: 'That is not part of a sitting.' };
  const list = s && e.part ? s[e.part] : null;
  const swap = function (arr, i, j) {
    if (j < 0 || j >= arr.length || i < 0 || i >= arr.length) return false;
    const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp; return true;
  };

  switch (e.kind) {
    case 'addLine': {
      const text = _pmText(e.text);
      if (!text) return { error: 'Please write the check.' };
      list.push(text); return out;
    }
    case 'editLine': {
      const text = _pmText(e.text);
      if (!text) return { error: 'Please write the check.' };
      if (list[e.index] === undefined) return { error: 'That check is no longer in this protocol.' };
      list[e.index] = text; return out;
    }
    case 'moveLine':
      return swap(list, e.index, e.index + e.dir) ? out : { error: 'That check cannot move further.' };
    case 'removeLine':
      if (list[e.index] === undefined) return { error: 'That check is no longer in this protocol.' };
      list.splice(e.index, 1); return out;
    case 'addSitting': {
      const label = _pmText(e.label);
      if (!label) return { error: 'Please name the sitting.' };
      out.push({ label: label, room: [], treatment: [], after: [], incomplete: [] }); return out;
    }
    case 'renameSitting': {
      const label = _pmText(e.label);
      if (!label) return { error: 'Please name the sitting.' };
      s.label = label; return out;
    }
    case 'moveSitting':
      return swap(out, e.sitting, e.sitting + e.dir) ? out : { error: 'That sitting cannot move further.' };
    case 'removeSitting':
      if (out.length === 1) return { error: 'A treatment needs at least one sitting.' };
      out.splice(e.sitting, 1); return out;
    default:
      return { error: 'Unknown change.' };
  }
};

/** What stops this protocol being approved, in plain words. Empty = may approve. */
window.KuBi.protocolBlockers = function (sittings) {
  const out = [];
  if (!sittings || !sittings.length) out.push('It has no sittings.');
  (sittings || []).forEach(function (s) {
    if (!s.room.length) out.push(s.label + ': room readiness is empty.');
    if (!s.treatment.length) out.push(s.label + ': treatment readiness is empty.');
    if (!s.after.length) out.push(s.label + ': the After list is empty.');
  });
  return out;
};

window.KuBi.protocolStore = (function () {
  let rows = {};            // treatment -> saved row (only changed treatments)
  let reachable = null;     // null: not asked yet · true · false
  let listeners = [];

  function notify() { listeners.slice().forEach(function (fn) { try { fn(); } catch (e) { /* keep going */ } }); }
  function sheet() { return window.KuBi.PROTOCOL_SHEET || {}; }

  function put(name, sittings, by, status) {
    const sync = window.KuBi.historySync;
    if (!sync || !sync.isConfigured() || !sync.protocolPut) {
      return Promise.resolve({ ok: false, reason: 'offline' });
    }
    const base = rows[name] ? rows[name].version : 0;
    return sync.protocolPut({ treatment: name, sittings: sittings, baseVersion: base, by: by || '', status: status })
      .then(function (json) {
        if (!json) return { ok: false, reason: 'offline' };
        if (json.status === 'conflict') {
          if (json.current) rows[name] = json.current; else delete rows[name];
          notify();
          return { ok: false, reason: 'conflict' };
        }
        rows[name] = json.row;
        notify();
        return { ok: true };
      });
  }

  return {
    names: function () { return Object.keys(sheet()); },
    /** The protocol in force: the clinic's saved one, or the built-in one. */
    sittingsOf: function (name) { return rows[name] ? rows[name].sittings : (sheet()[name] || null); },
    infoOf: function (name) {
      const r = rows[name];
      return {
        changed: !!r,
        status: r ? r.status : 'DRAFT',
        version: r ? r.version : 0,
        approvedBy: r ? r.approvedBy : null,
        approvedAt: r ? r.approvedAt : null,
        approvedVersion: r ? r.approvedVersion : null,
        updatedBy: r ? r.updatedBy : null,
      };
    },
    reachable: function () { return reachable; },
    hydrate: function () {
      const sync = window.KuBi.historySync;
      if (!sync || !sync.isConfigured() || !sync.protocolsAll) { reachable = false; notify(); return Promise.resolve(false); }
      return sync.protocolsAll().then(function (list) {
        if (!list) { reachable = false; notify(); return false; }
        const next = {};
        list.forEach(function (r) { if (r && r.treatment && Array.isArray(r.sittings)) next[r.treatment] = r; });
        rows = next; reachable = true; notify();
        return true;
      });
    },
    /** Apply one change and save it. Resolves to { ok } or { ok: false, reason | error }. */
    edit: function (name, change, by) {
      const next = window.KuBi.protocolEdit(this.sittingsOf(name), change);
      if (next.error) return Promise.resolve({ ok: false, error: next.error });
      return put(name, next, by, 'DRAFT');
    },
    approve: function (name, by, roleId) {
      if (!window.KuBi.mayApproveProtocols(roleId)) return Promise.resolve({ ok: false, error: 'Only a dentist may approve a protocol.' });
      const blockers = window.KuBi.protocolBlockers(this.sittingsOf(name));
      if (blockers.length) return Promise.resolve({ ok: false, error: blockers.join(' ') });
      if (this.infoOf(name).status === 'APPROVED') return Promise.resolve({ ok: false, error: 'This version is already approved.' });
      return put(name, this.sittingsOf(name), by, 'APPROVED');
    },
    subscribe: function (fn) {
      listeners.push(fn);
      return function () { listeners = listeners.filter(function (l) { return l !== fn; }); };
    },
    // Test seams.
    reset: function () { rows = {}; reachable = null; listeners = []; },
    _set: function (list) { rows = {}; (list || []).forEach(function (r) { rows[r.treatment] = r; }); reachable = true; notify(); },
  };
})();
