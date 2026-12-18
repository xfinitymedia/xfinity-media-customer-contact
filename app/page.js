'use client';

import { useEffect, useRef, useState } from 'react';
import {validateContact,validateStep,failureStatus,keepOpenText,portalUrl,STEPS,SMS_CONSENT_TEXT} from './intakeMessages';

const SUPABASE_URL = 'https://tewiyvnftjowcplnhdce.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_6TK07QQyLZWGGj1ZZpbkvg_mTXGheF2';
const MAX_FILE_SIZE = 25 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ['pdf','png','jpg','jpeg','webp','svg','ai','eps','zip'];
const EMPTY = { name:'', contact_name:'', email:'', phone:'', sms_updates:false, address:'', website:'' };

function fileKey(file) {
  return `${file.name}-${file.size}-${file.lastModified}`;
}

function cleanPayload(values) {
  return {
    name: String(values.name || '').trim(),
    contact_name: String(values.contact_name || '').trim() || null,
    email: String(values.email || '').trim().toLowerCase() || null,
    phone: String(values.phone || '').trim() || null,
    // Only asked once a phone number is typed; unticked unless the customer ticks it.
    sms_updates: String(values.phone || '').trim() ? (values.sms_updates ? 'true' : 'false') : null,
    address: String(values.address || '').trim() || null,
    website: String(values.website || '')
  };
}

export default function Page() {
  const submission = useRef(null);
  const field = useRef(null);
  const [values, setValues] = useState(EMPTY);
  const [step, setStep] = useState(0);
  const [status, setStatus] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [files, setFiles] = useState([]);
  const [fileNotes, setFileNotes] = useState({});

  const current = STEPS[step];
  const last = step === STEPS.length - 1;
  const left = STEPS.length - step - 1;

  // Put the cursor (and the phone keyboard) straight into each new question.
  useEffect(() => { field.current?.focus?.(); }, [step]);

  function setField(key, value) {
    setValues((now) => ({ ...now, [key]: value }));
  }

  function addFiles(selectedFiles) {
    const incoming = Array.from(selectedFiles || []);
    setFiles((now) => {
      const existing = new Set(now.map(fileKey));
      return [...now, ...incoming.filter((file) => !existing.has(fileKey(file)))];
    });
  }

  function removeFile(key) {
    setFiles((now) => now.filter((file) => fileKey(file) !== key));
    setFileNotes((now) => {
      const next = { ...now };
      delete next[key];
      return next;
    });
  }

  function updateFileNote(key, value) {
    setFileNotes((now) => ({ ...now, [key]: value }));
  }

  function next(event) {
    event.preventDefault();
    if (submitting) return;
    const problem = validateStep(current.id, cleanPayload(values));
    if (problem) return setStatus({ ok:false, message:problem, restart:true });
    setStatus(null);
    if (last) return void handleSubmit(event);
    setStep((now) => Math.min(now + 1, STEPS.length - 1));
  }

  function back() {
    if (submitting) return;
    setStatus(null);
    setStep((now) => Math.max(now - 1, 0));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setStatus(null);
    const payload = cleanPayload(values);

    const validation=validateContact(payload,files,fileNotes);
    if(validation)return setStatus({ok:false,message:validation});

    setSubmitting(true);
    try {
      if (!submission.current) submission.current = {
        id: crypto.randomUUID(),
        token: Array.from(crypto.getRandomValues(new Uint8Array(32)), value => value.toString(16).padStart(2, '0')).join('')
      };
      const body = new FormData();
      for (const [key, value] of Object.entries(payload)) body.append(key, value || '');
      body.append('submission_id', submission.current.id);
      body.append('access_token', submission.current.token);
      body.append('file_notes', JSON.stringify(files.map(file => String(fileNotes[fileKey(file)] || '').trim())));
      for (const file of files) body.append('files', file);
      const response = await fetch(`${SUPABASE_URL}/functions/v1/qr-customer-intake`, {
        method:'POST', headers:{ apikey: SUPABASE_PUBLISHABLE_KEY }, body
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw {intakeStatus:failureStatus(result)};
      submission.current = null;

      const uploadedCount = files.length;
      const portal = portalUrl(result.portal_token);
      setValues(EMPTY);
      setFiles([]);
      setFileNotes({});
      setStep(0);
      if (portal) {
        setStatus({ ok:true, done:true, portal, message:'Thank you! Opening your customer portal…' });
        window.location.assign(portal);
        return;
      }
      setStatus({ ok:true, done:true, message:uploadedCount ? `Thank you — your contact details and ${uploadedCount} file${uploadedCount === 1 ? '' : 's'} have been submitted.` : 'Thank you — your contact details have been submitted.' });
    } catch (error) {
      setStatus(error.intakeStatus || failureStatus(null));
    } finally {
      setSubmitting(false);
    }
  }

  if (status?.done) {
    return (
      <main className="wrap">
        <div className="brand"><div className="mark" aria-hidden="true"/><div className="brandtext">Xfinity Media</div></div>
        <section className="card done" role="status" aria-live="polite">
          <h1>You’re all set</h1>
          <p>{status.message}</p>
          {status.portal
            ? <a className="button" href={status.portal}>Open my portal</a>
            : <button type="button" onClick={() => setStatus(null)}>Start again</button>}
        </section>
      </main>
    );
  }

  const input = (props) => <input ref={field} id={current.id} value={values[current.id]} onChange={(e)=>setField(current.id, e.target.value)} {...props} />;

  return (
    <main className="wrap">
      <div className="brand"><div className="mark" aria-hidden="true"/><div className="brandtext">Xfinity Media</div></div>
      <section className="card">
        <div className="progress" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
          <div className="progress-text"><span>Step {step + 1} of {STEPS.length}</span><span>{left ? `${left} step${left === 1 ? '' : 's'} left` : 'Last step'}</span></div>
          <div className="progress-bar"><div style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} /></div>
        </div>
        <form onSubmit={next} noValidate>
          <h1><label htmlFor={current.id}>{current.title}</label></h1>
          <p>{current.help}</p>

          {current.id === 'name' && <>
            {input({ maxLength:150, required:true, autoComplete:'name', enterKeyHint:'next', placeholder:'Your name or business name' })}
            <label className="sub" htmlFor="contact_name">Contact person <span>(optional, if this is for a business)</span></label>
            <input id="contact_name" value={values.contact_name} onChange={(e)=>setField('contact_name', e.target.value)} maxLength="150" autoComplete="name" enterKeyHint="next" placeholder="Main contact" />
          </>}
          {current.id === 'email' && input({ type:'email', maxLength:200, autoComplete:'email', inputMode:'email', autoCapitalize:'none', spellCheck:false, enterKeyHint:'next', placeholder:'name@company.ca' })}
          {current.id === 'phone' && <>
            {input({ type:'tel', maxLength:60, autoComplete:'tel', inputMode:'tel', enterKeyHint:'next', placeholder:'604-555-0123' })}
            {String(values.phone || '').trim() && <label className="consent" htmlFor="sms_updates">
              <input id="sms_updates" type="checkbox" checked={values.sms_updates} onChange={(e)=>setField('sms_updates', e.target.checked)} />
              <span>{SMS_CONSENT_TEXT}</span>
            </label>}
          </>}
          {current.id === 'address' && <textarea ref={field} id="address" value={values.address} onChange={(e)=>setField('address', e.target.value)} maxLength="300" autoComplete="street-address" placeholder="Street, city, province, postal code" />}
          {current.id === 'files' && <div className="upload-field">
            <input ref={field} id="files" name="files" type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.svg,.ai,.eps,.zip" onChange={(e)=>{ addFiles(e.target.files); e.target.value=''; }} />
            <div className="hint">PDF, PNG, JPG, WEBP, SVG, AI, EPS or ZIP. Up to 10 files, totalling 25 MB or less. You can also add files later in your portal.</div>
            {files.length > 0 && (
              <div className="selected-files">
                <div className="selected-files-header">{files.length} file{files.length === 1 ? '' : 's'} selected</div>
                <div className="file-list">
                  {files.map((file)=>{
                    const key = fileKey(file);
                    return (
                      <div key={key} className="file-row">
                        <div className="file-row-top">
                          <div className="file-info"><strong>{file.name}</strong><span>{(file.size/1024/1024).toFixed(1)} MB</span></div>
                          <button type="button" className="remove-file" onClick={()=>removeFile(key)}>Remove</button>
                        </div>
                        <div className="file-note-wrap">
                          <label htmlFor={`note-${key}`}>Notes for this file</label>
                          <textarea id={`note-${key}`} className="file-note" maxLength="500" value={fileNotes[key] || ''} onChange={(e)=>updateFileNote(key, e.target.value)} placeholder="Optional — add any instructions or details about this attachment" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>}
          <div className="hidden" aria-hidden="true"><label htmlFor="website">Website</label><input id="website" name="website" tabIndex="-1" autoComplete="off" value={values.website} onChange={(e)=>setField('website', e.target.value)} /></div>

          {status && <div className={`status ${status.ok ? 'ok' : 'err'}`} role="status" aria-live="polite"><p>{status.message}</p>{!status.ok&&!status.restart&&<p>{keepOpenText}</p>}</div>}
          <div className="actions">
            {step > 0 && <button type="button" className="back" onClick={back} disabled={submitting}>Back</button>}
            <button type="submit" disabled={submitting}>{submitting ? 'Submitting…' : last ? (files.length ? `Finish & upload ${files.length} file${files.length === 1 ? '' : 's'}` : 'Finish') : (current.optional && !String(values[current.id] || '').trim() ? 'Skip' : 'Next')}</button>
          </div>
        </form>
      </section>
      <div className="fine">Your information and uploaded files are sent securely to Xfinity Media and are not displayed publicly.</div>
    </main>
  );
}
