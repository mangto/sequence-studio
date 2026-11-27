import React, { useMemo, useState } from 'react';
import BASE from '../data/items.json';
import { TYPES, T, EXAM_LABEL, TRACK_LABEL, typeColor, examTitle } from '../data/meta.js';
import { Field, useToast } from '../components/ui.jsx';
import { downloadJSON } from '../lib/store.js';
import { normalizeState } from '../engine/state.js';
import { normalizeEq } from '../engine/model.js';

const EMPTY = { year: 2028, exam: '6', track: '공통', no: 15, pts: 4, format: 'mc', type: 'rec', tags: [], summary: '', answer: '', img: '', ref: '', rec: null };

export default function DataView({ db, user, setUser, mine, setMine, setW, go }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [form, setForm] = useState(null);
  const [recText, setRecText] = useState('');
  const baseIds = useMemo(() => new Set(BASE.map((b) => b.id)), []);
  const rows = db.filter((i) => !q || `${examTitle(i)} ${i.summary} ${(i.tags || []).join(' ')}`.includes(q)).slice().reverse();

  const edit = (it) => { setForm({ ...it, tagsText: (it.tags || []).join(', ') }); setRecText(it.rec ? JSON.stringify(it.rec, null, 1) : ''); };
  const save = () => {
    const f = form;
    let rec = null;
    if (recText.trim()) { try { rec = JSON.parse(recText); } catch { toast('점화식 JSON 형식이 틀렸습니다'); return; } }
    const it = { year: +f.year, exam: f.exam, track: f.track, no: +f.no, pts: +f.pts, format: f.format, type: f.type, tags: f.tagsText.split(',').map((s) => s.trim()).filter(Boolean), summary: f.summary, answer: /^\d+$/.test(String(f.answer)) ? +f.answer : f.answer, img: f.img, ref: f.ref };
    if (rec) it.rec = rec;
    const id = f.id || `${it.year}-${it.exam}-${it.track}-${it.no}`;
    if (baseIds.has(id)) setUser((u) => ({ ...u, edits: { ...u.edits, [id]: it } }));
    else setUser((u) => ({ ...u, added: [...(u.added || []).filter((a) => a.id !== id), { ...it, id }] }));
    toast('기록을 저장했습니다'); setForm(null);
  };
  const del = (it) => {
    if (!window.confirm(`${examTitle(it)} 기록을 목록에서 뺄까요? 기본 기록은 “기본 기록으로 되돌리기”로 다시 살릴 수 있습니다.`)) return;
    if (baseIds.has(it.id)) setUser((u) => ({ ...u, hidden: [...new Set([...(u.hidden || []), it.id])] }));
    else setUser((u) => ({ ...u, added: (u.added || []).filter((a) => a.id !== it.id) }));
    setForm(null); toast('기록을 뺐습니다');
  };
  const revert = (id) => { setUser((u) => { const e = { ...u.edits }; delete e[id]; return { ...u, edits: e }; }); setForm(null); toast('기본값으로 되돌렸습니다'); };
  const importFile = async (file) => {
    try {
      const j = JSON.parse(await file.text());
      if (j.user) setUser({ edits: {}, added: [], hidden: [], ...j.user });
      if (Array.isArray(j.mine)) setMine(j.mine);
      toast('가져왔습니다');
    } catch { toast('JSON 파일을 읽지 못했습니다'); }
  };
  const changes = Object.keys(user.edits || {}).length + (user.added || []).length + (user.hidden || []).length;

  return (
    <div className="data">
      <section>
        <h2>기출 기록</h2>
        <p className="lede">평가원 게시판의 문제지·정답표에서 뽑은 기록 {BASE.length}개가 기본입니다. 고치거나 더한 내용은 이 브라우저에만 저장되니, 다른 기기로 옮길 때는 내보내기를 쓰세요. 직접 바꾼 기록 {changes}건.</p>
        <div className="row" style={{ marginBottom: 12 }}>
          <input type="search" placeholder="찾기" value={q} onChange={(e) => setQ(e.target.value)} aria-label="기록 찾기" />
          <button className="btn" onClick={() => { setForm({ ...EMPTY, tagsText: '' }); setRecText(''); }}>기록 추가</button>
          <button className="btn ghost" onClick={() => downloadJSON('수열출제실-백업.json', { version: 2, user, mine })}>내보내기</button>
          <label className="btn ghost" style={{ cursor: 'pointer' }}>가져오기<input type="file" accept=".json,application/json" hidden onChange={(e) => { e.target.files[0] && importFile(e.target.files[0]); e.target.value = ''; }} /></label>
          <button className="btn danger" disabled={!changes} onClick={() => { if (window.confirm('직접 고친 기록, 더한 기록, 뺀 기록을 모두 기본으로 되돌릴까요?')) setUser({ edits: {}, added: [], hidden: [] }); }}>기본 기록으로 되돌리기</button>
        </div>
        <div className="scroll">
          <table className="list">
            <thead><tr><th>시험</th><th className="num">번호</th><th className="num">배점</th><th>유형</th><th>구조 요약</th><th>정답</th></tr></thead>
            <tbody>{rows.map((i) => (
              <tr key={i.id} className="click" tabIndex={0} onClick={() => edit(i)} onKeyDown={(e) => e.key === 'Enter' && edit(i)}>
                <td style={{ whiteSpace: 'nowrap' }}>{i.year} {EXAM_LABEL[i.exam]} {i.track !== '공통' ? TRACK_LABEL[i.track] : ''}{i.edited ? ' *' : ''}</td>
                <td className="num">{i.no}</td><td className="num">{i.pts}</td>
                <td style={{ whiteSpace: 'nowrap' }}><span className="sw" style={{ background: typeColor(i.type), marginRight: 6 }} />{T[i.type]?.name}</td>
                <td className="small">{i.summary}</td><td>{String(i.answer)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>

        <h3 style={{ marginTop: 28 }}>내 문항</h3>
        {mine.length === 0 ? <p className="muted small">제작실 문제지에서 “내 문항에 저장”을 누르면 여기에 쌓입니다.</p> : (
          <table className="list"><thead><tr><th>저장일</th><th>이름</th><th className="num">정답</th><th /></tr></thead>
            <tbody>{mine.map((m) => (
              <tr key={m.id}><td>{m.at}</td><td>{m.title}</td><td className="num">{m.answer}</td>
                <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                  <button className="btn ghost" onClick={() => { setW(m.state?.engine === 'eq' ? normalizeEq(m.state) : normalizeState(m.state)); go('work'); }}>제작실에서 열기</button>{' '}
                  <button className="btn ghost" onClick={() => { if (window.confirm(`“${m.title}”을 지울까요?`)) setMine((a) => a.filter((x) => x.id !== m.id)); }}>지우기</button>
                </td></tr>
            ))}</tbody></table>
        )}
      </section>
      <aside>
        {form ? (
          <form className="panel form" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <h3 style={{ margin: 0 }}>{form.id ? examTitle(form) : '기록 추가'}</h3>
            <div className="three">
              <Field label="학년도"><input type="number" value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })} required /></Field>
              <Field label="시험"><select value={form.exam} onChange={(e) => setForm({ ...form, exam: e.target.value })}><option value="6">6월</option><option value="9">9월</option><option value="수능">수능</option></select></Field>
              <Field label="유형(트랙)"><select value={form.track} onChange={(e) => setForm({ ...form, track: e.target.value })}>{Object.entries(TRACK_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            </div>
            <div className="three">
              <Field label="번호"><input type="number" value={form.no} onChange={(e) => setForm({ ...form, no: e.target.value })} required /></Field>
              <Field label="배점"><select value={form.pts} onChange={(e) => setForm({ ...form, pts: e.target.value })}><option>2</option><option>3</option><option>4</option></select></Field>
              <Field label="형식"><select value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value })}><option value="mc">5지선다</option><option value="sa">단답형</option></select></Field>
            </div>
            <div className="two">
              <Field label="수열 유형"><select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{TYPES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
              <Field label="정답"><input type="text" value={form.answer ?? ''} onChange={(e) => setForm({ ...form, answer: e.target.value })} /></Field>
            </div>
            <Field label="태그 (쉼표로 구분)"><input type="text" value={form.tagsText} onChange={(e) => setForm({ ...form, tagsText: e.target.value })} /></Field>
            <Field label="구조 요약"><textarea rows={4} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} /></Field>
            <Field label="원문 이미지 경로"><input type="text" value={form.img || ''} placeholder="items/2028-06-c-15.png" onChange={(e) => setForm({ ...form, img: e.target.value })} /></Field>
            <Field label="출처 링크"><input type="text" value={form.ref || ''} onChange={(e) => setForm({ ...form, ref: e.target.value })} /></Field>
            <details><summary className="small">점화식(JSON, 고급)</summary>
              <textarea rows={8} className="code" value={recText} onChange={(e) => setRecText(e.target.value)} placeholder='{"domain":"nat","pieces":[...],"cond":{...}}' />
            </details>
            <div className="row">
              <button className="btn primary" type="submit">기록 저장</button>
              <button className="btn ghost" type="button" onClick={() => setForm(null)}>닫기</button>
              {form.id && form.edited && <button className="btn ghost" type="button" onClick={() => revert(form.id)}>기본값으로</button>}
              {form.id && <button className="btn danger" type="button" onClick={() => del(form)}>목록에서 빼기</button>}
            </div>
          </form>
        ) : (
          <div className="panel">
            <h3>기록 고치기</h3>
            <p className="small muted" style={{ margin: 0 }}>왼쪽 표에서 행을 누르면 여기서 고칠 수 있습니다. 새 학년도(예: 2028학년도) 문항은 “기록 추가”로 넣으세요.</p>
          </div>
        )}
      </aside>
    </div>
  );
}
