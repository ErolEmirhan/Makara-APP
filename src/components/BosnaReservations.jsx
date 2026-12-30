import React, { useState } from 'react';
import { istanbulDay, isPhysicalTable, HOLD_AFTER, reservationKey } from '../utils/bosnaReservations';

const inputStyle = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900';
const buttonStyle = 'rounded-xl px-3 py-2 text-sm font-bold bg-slate-100 text-slate-700 disabled:opacity-50';
const primaryStyle = 'rounded-xl px-4 py-3 text-sm font-bold bg-amber-400 text-amber-950 disabled:opacity-50';
const newForm = () => ({ tableId: '', date: istanbulDay(), time: '', people: '2', guest: '', note: '' });

export function ReservationDetails({ r }) {
  return <div className="space-y-1">
    <div className="font-black text-slate-900">{r.tableName} · {r.people} kişi</div>
    <div className="font-semibold text-amber-900">{r.date.split('-').reverse().join('.')} · {r.time}</div>
    {r.guest && <div className="text-sm text-slate-700">Misafir: {r.guest}</div>}
    {r.note && <div className="text-sm text-slate-700 whitespace-pre-wrap break-words">{r.note}</div>}
  </div>;
}
export default function BosnaReservations({ schedule, tables, canManage, onClose, save, startCreate = false }) {
  const [form, setForm] = useState(startCreate && canManage ? newForm() : null);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const day = istanbulDay(schedule.now);
  const update = (key, value) => setForm(prev => ({ ...prev, [key]: value }));
  const visible = schedule.rows.filter(r => showHistory || (r.date >= day && r.status === 'scheduled'));
  const execute = async command => {
    setBusy(true); setError('');
    try { await save(command); setForm(null); setEditing(null); }
    catch (e) { setError(e?.message || 'Rezervasyon kaydedilemedi. Tekrar deneyin.'); }
    finally { setBusy(false); }
  };
  const submit = e => {
    e.preventDefault();
    const id = editing?.id || (globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random().toString(36).slice(2));
    execute({ action: editing ? 'edit' : 'create', id, expectedUpdatedAt: editing?.updatedAt, input: form });
  };
  return <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-950/55 p-3" role="dialog" aria-modal="true" aria-label="Rezervasyonlar">
    <div className="flex w-full max-w-xl max-h-[90dvh] flex-col overflow-hidden rounded-2xl bg-white text-slate-900 shadow-2xl">
      <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4">
        <div><h2 className="text-xl font-black">Rezervasyonlar</h2><p className="text-xs text-slate-500">Makara Bosna · Türkiye saati</p></div>
        <button className={buttonStyle} onClick={onClose} disabled={busy}>Kapat</button>
      </div>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-5 py-4 space-y-3">
        <p className="text-xs text-slate-600">Masa, rezervasyondan 1 saat önce sarıya döner. Misafir geldiğinde kaydı kapatın; 30 dakika gecikmede sarı durum kalkar.</p>
        {schedule.error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{schedule.error}</p>}
        {!schedule.ready && !schedule.error && <p className="text-sm text-slate-500">Rezervasyonlar yükleniyor…</p>}
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {canManage && !form && <button className={primaryStyle + ' w-full'} disabled={busy || !schedule.ready} onClick={() => {setEditing(null); setForm(newForm()); setError('');}}>+ Rezervasyon yap</button>}
        {canManage && form && <form onSubmit={submit} className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
          <h3 className="font-bold">{editing ? 'Rezervasyonu düzenle' : 'Yeni rezervasyon'}</h3>
          <label className="block text-sm font-semibold">Masa<select className={inputStyle} value={form.tableId} onChange={e=>update('tableId',e.target.value)} required><option value="">Masa seçin</option>{tables.filter(isPhysicalTable).map(t=><option key={t.id} value={t.id}>{t.type === 'outside' ? 'Dış' : 'İç'} · {t.name}{t.hasOrder ? ' (şu an dolu)' : ''}</option>)}</select></label>
          <div className="grid grid-cols-2 gap-2">
            <label className="min-w-0 text-sm font-semibold">Tarih<input className={inputStyle} type="date" min={day} value={form.date} onChange={e=>update('date',e.target.value)} required /></label>
            <label className="min-w-0 text-sm font-semibold">Saat<input className={inputStyle} type="time" value={form.time} onChange={e=>update('time',e.target.value)} required /></label>
          </div>
          <label className="block text-sm font-semibold">Kişi sayısı<input className={inputStyle} type="number" min="1" max="99" value={form.people} onChange={e=>update('people',e.target.value)} required /></label>
          <label className="block text-sm font-semibold">Misafir adı (isteğe bağlı)<input className={inputStyle} maxLength={80} value={form.guest} onChange={e=>update('guest',e.target.value)} /></label>
          <label className="block text-sm font-semibold">Not (isteğe bağlı)<textarea className={inputStyle} rows={2} maxLength={240} value={form.note} onChange={e=>update('note',e.target.value)} /></label>
          <div className="flex gap-2"><button type="button" className={buttonStyle} disabled={busy} onClick={()=>{setForm(null);setEditing(null);setError('');}}>Vazgeç</button><button className={primaryStyle+' flex-1'} disabled={busy || !schedule.ready}>{busy?'Kaydediliyor…':'Kaydet'}</button></div>
        </form>}
        <div className="flex items-center justify-between"><h3 className="text-sm font-bold">{showHistory ? 'Tüm kayıtlar' : 'Bugün ve yaklaşan'}</h3><button className="text-xs font-bold text-slate-600 underline" onClick={()=>setShowHistory(v=>!v)}>{showHistory?'Yaklaşanlar':'Geçmişi göster'}</button></div>
        {schedule.ready && visible.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Henüz rezervasyon yok.</p>}
        {visible.map(r=>{
          const status = r.status === 'arrived' ? 'Misafir geldi' : r.status === 'cancelled' ? 'İptal' : schedule.now > r.startAt+HOLD_AFTER ? 'Süre geçti' : schedule.active(r.tableId)?.id === r.id ? 'Rezerve' : 'Planlandı';
          return <article key={r.id} className="rounded-xl border border-slate-200 p-3 space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-2"><ReservationDetails r={r}/><span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-bold text-amber-900">{status}</span></div>
            {canManage && r.status === 'scheduled' && <div className="flex flex-wrap gap-2">
              {r.date === day && <button className={buttonStyle} disabled={busy || !schedule.ready} onClick={()=>execute({action:'arrived',id:r.id,expectedUpdatedAt:r.updatedAt})}>Misafir geldi</button>}
              <button className={buttonStyle} disabled={busy || !schedule.ready} onClick={()=>{setEditing(r);setForm({tableId:r.tableId,date:r.date,time:r.time,people:String(r.people),guest:r.guest||'',note:r.note||''});setError('');}}>Düzenle</button>
              <button className={buttonStyle+' text-red-700'} disabled={busy || !schedule.ready} onClick={()=>{if(window.confirm('Rezervasyon iptal edilsin mi?')) execute({action:'cancelled',id:r.id,expectedUpdatedAt:r.updatedAt});}}>İptal et</button>
            </div>}
          </article>;
        })}
      </div>
    </div>
  </div>;
}

export function ReservationNotice({ reservations, onAcknowledge }) {
  if (!reservations.length) return null;
  return <div role="alertdialog" aria-modal="true" aria-label="Bugünkü rezervasyonlar" className="fixed inset-0 z-[11000] flex items-center justify-center bg-black/60 p-4">
    <div className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl text-slate-900">
      <h2 className="text-xl font-black">Bugünkü rezervasyonlar</h2>
      <p className="mt-1 text-sm text-slate-600">Misafirler için masaları saatinden önce hazırlayın.</p>
      <div className="my-4 space-y-2">{reservations.map(r=><div key={reservationKey(r)} className="rounded-xl border border-amber-300 bg-amber-50 p-3"><ReservationDetails r={r}/></div>)}</div>
      <button className={primaryStyle+' w-full'} onClick={()=>onAcknowledge(reservations)}>Tamam</button>
    </div>
  </div>;
}
