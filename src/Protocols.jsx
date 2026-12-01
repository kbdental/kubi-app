// Protocols.jsx — Management > Protocols. The protocol master.
//
// Every treatment in the clinic's protocol sheet, sitting by sitting: room
// readiness, treatment readiness, after, and what to record if the sitting
// is not completed. People whose role drafts protocols can change them;
// dentists approve them. Saved to the KuBi sheet, so every terminal checks
// the same thing (protocolMaster.js).

window.KuBi = window.KuBi || {};

window.KuBi.Protocols = function Protocols({ lang, currentUser }) {
  const t = window.KuBi.t;
  const store = window.KuBi.protocolStore;
  const [, setSeen] = React.useState(0);
  const [open, setOpen] = React.useState(null);
  const [query, setQuery] = React.useState('');

  React.useEffect(function () {
    const off = store.subscribe(function () { setSeen(function (n) { return n + 1; }); });
    if (store.reachable() === null) store.hydrate();
    return off;
  }, []);

  const roleId = currentUser && currentUser.role;
  const mayEdit = window.KuBi.mayEditProtocols(roleId);
  const mayApprove = window.KuBi.mayApproveProtocols(roleId);

  if (open) {
    return <ProtocolDetail name={open} back={function () { setOpen(null); }} lang={lang}
                           mayEdit={mayEdit} mayApprove={mayApprove} currentUser={currentUser} />;
  }

  const names = store.names();
  const shown = names.filter(function (n) { return n.toLowerCase().indexOf(query.trim().toLowerCase()) !== -1; });
  const drafts = names.filter(function (n) { return store.infoOf(n).status !== 'APPROVED'; }).length;

  return (
    <div className="card pm-card">
      <div className="pm-head">
        <div>
          <div className="pm-title">{t('pm.title', lang)}</div>
          <div className="module-sub">
            {names.length} {t('pm.treatments', lang)} · {drafts === 0 ? t('pm.allApproved', lang) : drafts + ' ' + t('pm.awaiting', lang)}
          </div>
        </div>
        <input className="pm-search" placeholder={t('pm.search', lang)} value={query}
               onChange={function (e) { setQuery(e.target.value); }} aria-label={t('pm.search', lang)} />
      </div>
      {store.reachable() === false ? <div className="pm-note pm-note-warn">{t('pm.offline', lang)}</div> : null}
      <ul className="pm-list">
        {shown.map(function (n) {
          const info = store.infoOf(n);
          const sittings = store.sittingsOf(n) || [];
          return (
            <li key={n}>
              <button className="pm-row" onClick={function () { setOpen(n); }}>
                <span className="pm-row-name">{n}</span>
                <span className="pm-row-meta">{sittings.length} {sittings.length === 1 ? t('pm.sitting', lang) : t('pm.sittings', lang)}</span>
                <span className={'pm-pill ' + (info.status === 'APPROVED' ? 'pm-pill-ok' : 'pm-pill-draft')}>
                  {info.status === 'APPROVED' ? t('pm.approved', lang) : t('pm.draft', lang)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

function ProtocolDetail({ name, back, lang, mayEdit, mayApprove, currentUser }) {
  const t = window.KuBi.t;
  const store = window.KuBi.protocolStore;
  const [, setSeen] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState(null);
  React.useEffect(function () {
    return store.subscribe(function () { setSeen(function (n) { return n + 1; }); });
  }, []);

  const sittings = store.sittingsOf(name) || [];
  const info = store.infoOf(name);
  const blockers = window.KuBi.protocolBlockers(sittings);
  const by = currentUser ? currentUser.name : '';

  function result(r) {
    setBusy(false);
    if (r.ok) { setMsg(null); return true; }
    if (r.error) setMsg({ bad: true, text: r.error });
    else if (r.reason === 'conflict') setMsg({ bad: true, text: t('pm.conflict', lang) });
    else setMsg({ bad: true, text: t('pm.notSaved', lang) });
    return false;
  }
  function change(c) { setBusy(true); return store.edit(name, c, by).then(result); }
  function approve() { setBusy(true); store.approve(name, by, currentUser && currentUser.role).then(result); }

  const approved = info.status === 'APPROVED';

  return (
    <div className="card pm-card">
      <button className="btn-ghost pm-back" onClick={back}>← {t('pm.back', lang)}</button>
      <div className="pm-title">{name}</div>

      <div className={'pm-status ' + (approved ? 'pm-status-ok' : 'pm-status-draft')}>
        <strong>{approved ? t('pm.approvedLong', lang) : t('pm.draftLong', lang)}</strong>
        <div className="pm-status-sub">
          {approved
            ? t('pm.approvedBy', lang) + ' ' + (info.approvedBy || '') + (info.approvedAt ? ' · ' + new Date(info.approvedAt).toLocaleDateString('en-IN') : '')
            : info.approvedVersion
              ? t('pm.changedSince', lang)
              : info.changed ? t('pm.changedNever', lang) : t('pm.asLoaded', lang)}
        </div>
        {mayApprove && !approved ? (
          <button className={'btn-primary pm-approve' + (blockers.length || busy ? ' btn-disabled' : '')}
                  disabled={!!blockers.length || busy} onClick={approve}>
            {t('pm.approve', lang)}
          </button>
        ) : null}
      </div>

      {!approved && blockers.length ? (
        <div className="pm-note pm-note-warn">{blockers.map(function (b) { return <div key={b}>{b}</div>; })}</div>
      ) : null}
      {msg ? <div className={'pm-note ' + (msg.bad ? 'pm-note-bad' : '')}>{msg.text}</div> : null}

      {sittings.map(function (s, si) {
        return (
          <div className="pm-sitting" key={si + s.label}>
            <div className="pm-sitting-head">
              <SittingName label={s.label} mayEdit={mayEdit} busy={busy}
                           onSave={function (label) { return change({ kind: 'renameSitting', sitting: si, label: label }); }} />
              {mayEdit ? (
                <span className="pm-tools">
                  <button disabled={busy || si === 0} onClick={function () { change({ kind: 'moveSitting', sitting: si, dir: -1 }); }} aria-label={t('pm.up', lang)}>↑</button>
                  <button disabled={busy || si === sittings.length - 1} onClick={function () { change({ kind: 'moveSitting', sitting: si, dir: 1 }); }} aria-label={t('pm.down', lang)}>↓</button>
                  <button disabled={busy || sittings.length === 1} onClick={function () { change({ kind: 'removeSitting', sitting: si }); }}>{t('pm.removeSitting', lang)}</button>
                </span>
              ) : null}
            </div>
            {window.KuBi.PROTOCOL_PARTS.map(function (part) {
              return (
                <Part key={part} part={part} lines={s[part] || []} lang={lang} mayEdit={mayEdit} busy={busy}
                      change={function (c) { return change(Object.assign({ sitting: si, part: part }, c)); }} />
              );
            })}
          </div>
        );
      })}

      {mayEdit ? (
        <div className="pm-sitting">
          <div className="field-label">{t('pm.addSitting', lang)}</div>
          <AddLine placeholder={t('pm.sittingExample', lang)} busy={busy} lang={lang}
                   onAdd={function (label) { return change({ kind: 'addSitting', label: label }); }} />
        </div>
      ) : null}
    </div>
  );
}

function Part({ part, lines, lang, mayEdit, busy, change }) {
  const t = window.KuBi.t;
  const [editing, setEditing] = React.useState(null);
  return (
    <div className="pm-part">
      <div className="pm-part-head">{t('pm.part.' + part, lang)} <span className="pm-count">{lines.length}</span></div>
      {lines.length === 0 ? <div className="pm-empty">{t('pm.nothing', lang)}</div> : null}
      <ol className="pm-lines">
        {lines.map(function (line, i) {
          if (editing === i) {
            return (
              <li key={i} className="pm-line">
                <EditText value={line} busy={busy} lang={lang}
                          onCancel={function () { setEditing(null); }}
                          onSave={function (text) { return change({ kind: 'editLine', index: i, text: text }).then(function (ok) { if (ok) setEditing(null); return ok; }); }} />
              </li>
            );
          }
          return (
            <li key={i} className="pm-line">
              <span className="pm-line-text">{line}</span>
              {mayEdit ? (
                <span className="pm-tools">
                  <button disabled={busy || i === 0} onClick={function () { change({ kind: 'moveLine', index: i, dir: -1 }); }} aria-label={t('pm.up', lang)}>↑</button>
                  <button disabled={busy || i === lines.length - 1} onClick={function () { change({ kind: 'moveLine', index: i, dir: 1 }); }} aria-label={t('pm.down', lang)}>↓</button>
                  <button disabled={busy} onClick={function () { setEditing(i); }}>{t('pm.edit', lang)}</button>
                  <button disabled={busy} onClick={function () { change({ kind: 'removeLine', index: i }); }}>{t('pm.remove', lang)}</button>
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
      {mayEdit ? (
        <AddLine placeholder={t('pm.addCheck', lang)} busy={busy} lang={lang}
                 onAdd={function (text) { return change({ kind: 'addLine', text: text }); }} />
      ) : null}
    </div>
  );
}

function SittingName({ label, mayEdit, busy, onSave }) {
  const [editing, setEditing] = React.useState(false);
  if (editing) {
    return <EditText value={label} busy={busy} onCancel={function () { setEditing(false); }}
                     onSave={function (v) { return onSave(v).then(function (ok) { if (ok) setEditing(false); return ok; }); }} />;
  }
  return (
    <span className="pm-sitting-name">
      {label}
      {mayEdit ? <button className="pm-rename" disabled={busy} onClick={function () { setEditing(true); }}>✎</button> : null}
    </span>
  );
}

function AddLine({ placeholder, busy, onAdd, lang }) {
  const t = window.KuBi.t;
  const [text, setText] = React.useState('');
  return (
    <form className="pm-add" onSubmit={function (e) {
      e.preventDefault();
      if (!text.trim()) return;
      onAdd(text).then(function (ok) { if (ok) setText(''); });
    }}>
      <input value={text} placeholder={placeholder} aria-label={placeholder} onChange={function (e) { setText(e.target.value); }} />
      <button type="submit" className="btn-primary" disabled={busy || !text.trim()}>{t('pm.add', lang)}</button>
    </form>
  );
}

function EditText({ value, busy, onSave, onCancel, lang }) {
  const t = window.KuBi.t;
  const [text, setText] = React.useState(value);
  return (
    <form className="pm-add" onSubmit={function (e) { e.preventDefault(); onSave(text); }}>
      <input value={text} autoFocus onChange={function (e) { setText(e.target.value); }} />
      <button type="submit" className="btn-primary" disabled={busy || text.trim() === value || !text.trim()}>{t('pm.save', lang)}</button>
      <button type="button" className="btn-ghost" onClick={onCancel}>{t('pm.cancel', lang)}</button>
    </form>
  );
}
