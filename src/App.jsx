import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Calendar, Plus, X, MapPin, Users, AlertTriangle, ChevronLeft, ChevronRight, Sparkles, PartyPopper, Check, Pencil, Trash2, LayoutGrid, CalendarDays } from 'lucide-react';
import { subscribeBookings, addBooking, updateBooking, deleteBookingRemote } from './firebase.js';

// ---------- Constants ----------

const FUNCTION_TYPES = [
  { id: 'mehendi', label: 'Mehendi', color: '#2F6B4F', bg: '#E7F1EA' },
  { id: 'haldi', label: 'Haldi', color: '#B8860B', bg: '#FBF2D9' },
  { id: 'sangeet', label: 'Sangeet', color: '#8B3A9E', bg: '#F3E5F7' },
  { id: 'wedding', label: 'Wedding', color: '#C0392B', bg: '#FBE4E1' },
  { id: 'reception', label: 'Reception', color: '#1F5C8B', bg: '#E3EEF6' },
  { id: 'engagement', label: 'Engagement', color: '#A85423', bg: '#FBE9DC' },
  { id: 'other', label: 'Other Function', color: '#5C5C5C', bg: '#ECECEC' },
];

const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const DAY_NAMES = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

function fnMeta(id) {
  return FUNCTION_TYPES.find(f => f.id === id) || FUNCTION_TYPES[FUNCTION_TYPES.length - 1];
}

function toISO(y, m, d) {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function parseISO(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function dateRangeArray(startISO, endISO) {
  const out = [];
  let cur = parseISO(startISO);
  const end = parseISO(endISO);
  while (cur <= end) {
    out.push(toISO(cur.getFullYear(), cur.getMonth(), cur.getDate()));
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

function fmtDatePretty(iso) {
  const d = parseISO(iso);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function fmtRangePretty(startISO, endISO) {
  if (startISO === endISO) return fmtDatePretty(startISO);
  return `${fmtDatePretty(startISO)} — ${fmtDatePretty(endISO)}`;
}

function uid() {
  return 'bk_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// ---------- Main App ----------

export default function WeddingCalendarApp() {
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [storageOk, setStorageOk] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [selectedDate, setSelectedDate] = useState(null);
  const [dayModalDate, setDayModalDate] = useState(null);
  const [toast, setToast] = useState(null);
  const [conflictWarning, setConflictWarning] = useState(null);
  const [pendingSubmission, setPendingSubmission] = useState(null);
  const [filterFn, setFilterFn] = useState('all');
  const [saving, setSaving] = useState(false);
  const [viewMode, setViewMode] = useState('calendar'); // 'calendar' | 'overview'

  // Form state — shared name, plus a list of "function rows" (each its own function/venue/dates)
  // so one person can book several functions across different dates in a single submission.
  const [formName, setFormName] = useState('');
  const [formRows, setFormRows] = useState([]);
  const [formError, setFormError] = useState('');
  const [editingId, setEditingId] = useState(null); // booking id being edited, or null when adding new

  function makeEmptyRow(startISO) {
    return {
      rowId: uid(),
      functionType: 'wedding',
      venue: '',
      startDate: startISO || '',
      endDate: startISO || '',
    };
  }

  function updateRow(rowId, patch) {
    setFormRows(rows => rows.map(r => (r.rowId === rowId ? { ...r, ...patch } : r)));
  }

  function addRow() {
    setFormRows(rows => [...rows, makeEmptyRow('')]);
  }

  function removeRow(rowId) {
    setFormRows(rows => rows.filter(r => r.rowId !== rowId));
  }

  useEffect(() => {
    const unsubscribe = subscribeBookings(result => {
      if (result === null) {
        setStorageOk(false);
        setLoading(false);
        return;
      }
      setStorageOk(true);
      setBookings(result);
      setLoading(false);
    });
    return () => unsubscribe && unsubscribe();
  }, []);

  const showToast = useCallback((msg, kind = 'success') => {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 3200);
  }, []);

  const monthGrid = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const startWeekday = firstOfMonth.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < startWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [viewYear, viewMonth]);

  const bookingsByDate = useMemo(() => {
    const map = {};
    for (const b of bookings) {
      if (filterFn !== 'all' && b.functionType !== filterFn) continue;
      for (const iso of dateRangeArray(b.startDate, b.endDate)) {
        if (!map[iso]) map[iso] = [];
        map[iso].push(b);
      }
    }
    return map;
  }, [bookings, filterFn]);

  const conflictDates = useMemo(() => {
    const set = new Set();
    Object.entries(bookingsByDate).forEach(([iso, arr]) => {
      const uniqueNames = new Set(arr.map(b => b.name.trim().toLowerCase()));
      if (uniqueNames.size > 1) set.add(iso);
    });
    return set;
  }, [bookingsByDate]);

  // Month-by-month counts for the year overview — always computed from ALL bookings,
  // ignoring the calendar's function-type filter, so the overview stays a stable summary.
  const monthStats = useMemo(() => {
    const perDate = {};
    for (const b of bookings) {
      for (const iso of dateRangeArray(b.startDate, b.endDate)) {
        if (!perDate[iso]) perDate[iso] = [];
        perDate[iso].push(b);
      }
    }
    const stats = {}; // key "YYYY-MM" -> { bookingIds: Set, clashDays: number }
    Object.entries(perDate).forEach(([iso, arr]) => {
      const ym = iso.slice(0, 7);
      if (!stats[ym]) stats[ym] = { bookingIds: new Set(), clashDays: 0 };
      arr.forEach(b => stats[ym].bookingIds.add(b.id));
      const uniqueNames = new Set(arr.map(b => b.name.trim().toLowerCase()));
      if (uniqueNames.size > 1) stats[ym].clashDays += 1;
    });
    return stats;
  }, [bookings]);

  const overviewYears = [today.getFullYear(), today.getFullYear() + 1, today.getFullYear() + 2];

  function openFormForDate(iso) {
    setEditingId(null);
    setFormName('');
    setFormRows([makeEmptyRow(iso)]);
    setFormError('');
    setShowForm(true);
  }

  function openEditForm(booking) {
    setEditingId(booking.id);
    setFormName(booking.name);
    setFormRows([{
      rowId: uid(),
      functionType: booking.functionType,
      venue: booking.venue,
      startDate: booking.startDate,
      endDate: booking.endDate,
    }]);
    setFormError('');
    setShowForm(true);
  }

  function checkOverlap(startISO, endISO, excludeId, selfName) {
    const range = new Set(dateRangeArray(startISO, endISO));
    const clashes = [];
    const selfKey = (selfName || '').trim().toLowerCase();
    for (const b of bookings) {
      if (b.id === excludeId) continue;
      if (selfKey && b.name.trim().toLowerCase() === selfKey) continue; // don't flag own other bookings
      const theirRange = dateRangeArray(b.startDate, b.endDate);
      if (theirRange.some(d => range.has(d))) clashes.push(b);
    }
    return clashes;
  }

  async function commitNewBookings(bookingsToCreate) {
    setSaving(true);
    try {
      for (const b of bookingsToCreate) {
        const { id, rowId, ...bookingData } = b;
        await addBooking(bookingData);
      }
      setSaving(false);
      return true;
    } catch (e) {
      console.error('Failed to save booking(s):', e);
      setSaving(false);
      setStorageOk(false);
      return false;
    }
  }

  async function commitEditedBooking(id, booking) {
    setSaving(true);
    try {
      const { id: _drop, rowId, ...bookingData } = booking;
      await updateBooking(id, bookingData);
      setSaving(false);
      return true;
    } catch (e) {
      console.error('Failed to update booking:', e);
      setSaving(false);
      setStorageOk(false);
      return false;
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    setFormError('');

    if (!formName.trim()) { setFormError('Please enter your name.'); return; }
    if (formRows.length === 0) { setFormError('Add at least one function to book.'); return; }

    for (const row of formRows) {
      if (!row.venue.trim()) { setFormError('Please enter the city or venue for every function.'); return; }
      if (!row.startDate || !row.endDate) { setFormError('Please pick both start and end dates for every function.'); return; }
      if (parseISO(row.endDate) < parseISO(row.startDate)) { setFormError('One of your end dates is before its start date — check your dates.'); return; }
    }

    const preparedBookings = formRows.map(row => ({
      id: uid(),
      name: formName.trim(),
      functionType: row.functionType,
      venue: row.venue.trim(),
      startDate: row.startDate,
      endDate: row.endDate,
      createdAt: new Date().toISOString(),
    }));

    // Collect overlap warnings across all rows being submitted (excluding the booking being edited, if any)
    const allClashes = [];
    for (const b of preparedBookings) {
      const clashes = checkOverlap(b.startDate, b.endDate, editingId, formName);
      for (const c of clashes) {
        if (!allClashes.find(x => x.id === c.id)) allClashes.push(c);
      }
    }

    if (allClashes.length > 0) {
      setPendingSubmission(preparedBookings);
      setConflictWarning(allClashes);
      return;
    }

    finalizeBooking(preparedBookings);
  }

  async function finalizeBooking(preparedBookings) {
    let ok;
    if (editingId) {
      ok = await commitEditedBooking(editingId, preparedBookings[0]);
    } else {
      ok = await commitNewBookings(preparedBookings);
    }
    setShowForm(false);
    setConflictWarning(null);
    setPendingSubmission(null);
    setEditingId(null);
    if (ok) {
      const label = preparedBookings.length > 1
        ? `${preparedBookings.length} functions booked for ${formName.trim()}`
        : `${editingId ? 'Updated' : 'Booked'}! ${fnMeta(preparedBookings[0].functionType).label} for ${preparedBookings[0].name} — ${fmtRangePretty(preparedBookings[0].startDate, preparedBookings[0].endDate)}`;
      showToast(label, 'success');
    } else {
      showToast('Sync failed — check your connection and try again.', 'warn');
    }
  }

  async function deleteBooking(id) {
    setSaving(true);
    try {
      await deleteBookingRemote(id);
      setSaving(false);
      showToast('Booking removed.', 'success');
    } catch (e) {
      console.error('Failed to delete booking:', e);
      setSaving(false);
      showToast('Could not remove booking — check your connection.', 'warn');
    }
  }

  function goMonth(delta) {
    let m = viewMonth + delta;
    let y = viewYear;
    if (m < 0) { m = 11; y -= 1; }
    if (m > 11) { m = 0; y += 1; }
    setViewMonth(m);
    setViewYear(y);
  }

  function jumpToMonth(year, monthIdx) {
    setViewYear(year);
    setViewMonth(monthIdx);
    setViewMode('calendar');
  }

  const totalBookings = bookings.length;
  const totalConflicts = conflictDates.size;

  return (
    <div style={styles.page}>
      <style>{`
        @keyframes floatIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes popIn { from { opacity: 0; transform: scale(0.94); } to { opacity: 1; transform: scale(1); } }
        @keyframes heroIn { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes glowDrift { 0%, 100% { transform: translate(0,0) scale(1); } 50% { transform: translate(2%, -3%) scale(1.05); } }
        .sc-cell:hover { background: #FCF6E8 !important; cursor: pointer; }
        .sc-chip:hover { filter: brightness(0.95); }
        .sc-btn { transition: transform 0.15s ease, box-shadow 0.15s ease, background 0.15s ease; }
        .sc-btn:hover { transform: translateY(-1px); }
        .sc-btn:active { transform: translateY(0); }
        input, select { font-family: inherit; }
        ::selection { background: #F4D793; }
        .sc-hero-title { animation: heroIn 0.6s cubic-bezier(0.16,1,0.3,1) both; }
        .sc-hero-stats { animation: heroIn 0.6s cubic-bezier(0.16,1,0.3,1) 0.1s both; }
        .sc-glow { animation: glowDrift 14s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) {
          .sc-hero-title, .sc-hero-stats, .sc-glow { animation: none; }
        }
      `}</style>

      {/* Hero */}
      <header style={styles.hero}>
        <div className="sc-glow" style={styles.heroGlow} aria-hidden="true" />
        <div style={styles.heroInner}>
          <div className="sc-hero-title" style={styles.heroTitleWrap}>
            <div style={styles.heroEyebrow}>
              <PartyPopper size={15} color="#E8B978" strokeWidth={2.2} />
              <span>Wedding season, sorted</span>
            </div>
            <h1 style={styles.h1}>The Shaadi<br />Season Board</h1>
          </div>
          <div className="sc-hero-stats" style={styles.statRow}>
            <Stat label="dates booked" value={totalBookings} />
            <Stat label="clashing days" value={totalConflicts} warn={totalConflicts > 0} />
          </div>
        </div>
      </header>


      {!storageOk && (
        <div style={styles.storageWarnBanner}>
          <AlertTriangle size={16} />
          Sync to the shared board is having trouble — your latest change may only be visible to you until this resolves.
        </div>
      )}

      <main style={styles.main}>
        {/* View toggle */}
        <div style={styles.viewToggleRow}>
          <button
            className="sc-btn"
            style={{ ...styles.viewToggleBtn, ...(viewMode === 'calendar' ? styles.viewToggleBtnActive : {}) }}
            onClick={() => setViewMode('calendar')}
          >
            <CalendarDays size={14} /> Calendar
          </button>
          <button
            className="sc-btn"
            style={{ ...styles.viewToggleBtn, ...(viewMode === 'overview' ? styles.viewToggleBtnActive : {}) }}
            onClick={() => setViewMode('overview')}
          >
            <LayoutGrid size={14} /> Year overview
          </button>
        </div>

        {viewMode === 'calendar' && (
        <>
        {/* Controls */}
        <div style={styles.controlsRow}>
          <div style={styles.monthNav}>
            <button className="sc-btn" style={styles.iconBtn} onClick={() => goMonth(-1)} aria-label="Previous month">
              <ChevronLeft size={18} />
            </button>
            <div style={styles.monthLabel}>{MONTH_NAMES[viewMonth]} {viewYear}</div>
            <button className="sc-btn" style={styles.iconBtn} onClick={() => goMonth(1)} aria-label="Next month">
              <ChevronRight size={18} />
            </button>
            <button className="sc-btn" style={styles.todayBtn} onClick={() => { setViewMonth(today.getMonth()); setViewYear(today.getFullYear()); }}>
              Today
            </button>
          </div>
          <button className="sc-btn" style={styles.primaryBtn} onClick={() => openFormForDate(null)}>
            <Plus size={17} /> Book a date
          </button>
        </div>

        {/* Legend / filter */}
        <div style={styles.legendRow}>
          <button
            className="sc-btn"
            style={{ ...styles.legendChip, background: filterFn === 'all' ? '#231F1A' : '#fff', color: filterFn === 'all' ? '#fff' : '#231F1A', borderColor: '#231F1A' }}
            onClick={() => setFilterFn('all')}
          >
            All functions
          </button>
          {FUNCTION_TYPES.map(f => (
            <button
              key={f.id}
              className="sc-btn"
              style={{
                ...styles.legendChip,
                background: filterFn === f.id ? f.color : f.bg,
                color: filterFn === f.id ? '#fff' : f.color,
                borderColor: f.color,
              }}
              onClick={() => setFilterFn(filterFn === f.id ? 'all' : f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Calendar */}
        {loading ? (
          <div style={styles.loadingBox}>Loading the season's chaos…</div>
        ) : (
          <div style={styles.calendarCard}>
            <div style={styles.weekHeaderRow}>
              {DAY_NAMES.map(d => <div key={d} style={styles.weekHeaderCell}>{d}</div>)}
            </div>
            <div style={styles.gridWrap}>
              {monthGrid.map((day, idx) => {
                if (day === null) return <div key={idx} style={styles.emptyCell} />;
                const iso = toISO(viewYear, viewMonth, day);
                const dayBookings = bookingsByDate[iso] || [];
                const isConflict = conflictDates.has(iso);
                const isToday = iso === toISO(today.getFullYear(), today.getMonth(), today.getDate());
                return (
                  <div
                    key={idx}
                    className="sc-cell"
                    style={{
                      ...styles.dayCell,
                      background: isConflict ? '#FDECEA' : '#fff',
                      border: isToday ? '2px solid #A85423' : isConflict ? '1px solid #E8A79E' : '1px solid #EFE7D6',
                    }}
                    onClick={() => setDayModalDate(iso)}
                  >
                    <div style={styles.dayCellTop}>
                      <span style={{ ...styles.dayNum, color: isToday ? '#A85423' : '#231F1A' }}>{day}</span>
                      {isConflict && <AlertTriangle size={13} color="#C0392B" />}
                    </div>
                    <div style={styles.chipsWrap}>
                      {dayBookings.slice(0, 3).map(b => {
                        const meta = fnMeta(b.functionType);
                        return (
                          <div key={b.id + iso} className="sc-chip" style={{ ...styles.chip, background: meta.bg, color: meta.color }}>
                            {b.name.split(' ')[0]} · {meta.label}
                          </div>
                        );
                      })}
                      {dayBookings.length > 3 && (
                        <div style={styles.moreChip}>+{dayBookings.length - 3} more</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        </>
        )}

        {viewMode === 'overview' && (
          <div style={styles.overviewWrap}>
            <p style={styles.overviewHint}>Tap any month to jump straight into it. Numbers show how many bookings touch that month.</p>
            {overviewYears.map(year => (
              <div key={year} style={styles.overviewYearCard}>
                <h3 style={styles.overviewYearTitle}>{year}</h3>
                <div style={styles.overviewMonthGrid}>
                  {MONTH_NAMES.map((mName, mIdx) => {
                    const ym = `${year}-${String(mIdx + 1).padStart(2, '0')}`;
                    const stat = monthStats[ym];
                    const count = stat ? stat.bookingIds.size : 0;
                    const clashDays = stat ? stat.clashDays : 0;
                    const isCurrentMonth = year === today.getFullYear() && mIdx === today.getMonth();
                    return (
                      <button
                        key={mIdx}
                        type="button"
                        className="sc-btn"
                        style={{
                          ...styles.overviewMonthTile,
                          opacity: count === 0 ? 0.55 : 1,
                          border: isCurrentMonth ? '2px solid #A85423' : clashDays > 0 ? '1px solid #E8A79E' : '1px solid #EFE7D6',
                          background: clashDays > 0 ? '#FDECEA' : '#fff',
                        }}
                        onClick={() => jumpToMonth(year, mIdx)}
                      >
                        <span style={styles.overviewMonthName}>{mName.slice(0, 3)}</span>
                        <span style={styles.overviewMonthCount}>{count}</span>
                        {clashDays > 0 && (
                          <span style={styles.overviewClashRow}>
                            <AlertTriangle size={10} color="#C0392B" /> {clashDays}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* All bookings list */}
        <section style={styles.listSection}>
          <h2 style={styles.listHeading}>
            <Users size={18} color="#A85423" /> Everyone's dates
          </h2>
          {bookings.length === 0 ? (
            <div style={styles.emptyState}>
              No one's booked anything yet. Be the first — tap "Book a date" above.
            </div>
          ) : (
            <div style={styles.bookingList}>
              {[...bookings]
                .sort((a, b) => a.startDate.localeCompare(b.startDate))
                .map(b => {
                  const meta = fnMeta(b.functionType);
                  const hasClash = dateRangeArray(b.startDate, b.endDate).some(d => conflictDates.has(d));
                  return (
                    <div key={b.id} style={{ ...styles.bookingRow, borderLeft: `4px solid ${meta.color}` }}>
                      <div style={styles.bookingRowMain}>
                        <div style={styles.bookingRowTitle}>
                          <span style={{ fontWeight: 700 }}>{b.name}</span>
                          <span style={{ ...styles.fnBadge, background: meta.bg, color: meta.color }}>{meta.label}</span>
                          {hasClash && <span style={styles.clashBadge}><AlertTriangle size={11} /> overlap</span>}
                        </div>
                        <div style={styles.bookingRowMeta}>
                          <Calendar size={13} /> {fmtRangePretty(b.startDate, b.endDate)}
                          <span style={{ margin: '0 6px', opacity: 0.4 }}>•</span>
                          <MapPin size={13} /> {b.venue}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button style={styles.iconActionBtn} onClick={() => openEditForm(b)} aria-label={`Edit ${b.name}'s booking`}>
                          <Pencil size={14} />
                        </button>
                        <button style={styles.deleteBtn} onClick={() => deleteBooking(b.id)} aria-label={`Remove ${b.name}'s booking`}>
                          <X size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </section>
      </main>

      {/* Day detail modal */}
      {dayModalDate && (
        <Modal onClose={() => setDayModalDate(null)}>
          <div style={styles.modalHeaderRow}>
            <h3 style={styles.modalTitle}>{fmtDatePretty(dayModalDate)}</h3>
            <button style={styles.modalClose} onClick={() => setDayModalDate(null)}><X size={18} /></button>
          </div>
          {(bookingsByDate[dayModalDate] || []).length === 0 ? (
            <p style={styles.mutedText}>Nothing booked on this date yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
              {(bookingsByDate[dayModalDate] || []).map(b => {
                const meta = fnMeta(b.functionType);
                return (
                  <div key={b.id} style={{ ...styles.bookingRow, borderLeft: `4px solid ${meta.color}` }}>
                    <div style={styles.bookingRowMain}>
                      <div style={styles.bookingRowTitle}>
                        <span style={{ fontWeight: 700 }}>{b.name}</span>
                        <span style={{ ...styles.fnBadge, background: meta.bg, color: meta.color }}>{meta.label}</span>
                      </div>
                      <div style={styles.bookingRowMeta}>
                        <Calendar size={13} /> {fmtRangePretty(b.startDate, b.endDate)}
                        <span style={{ margin: '0 6px', opacity: 0.4 }}>•</span>
                        <MapPin size={13} /> {b.venue}
                      </div>
                    </div>
                    <button style={styles.iconActionBtn} onClick={() => { setDayModalDate(null); openEditForm(b); }} aria-label={`Edit ${b.name}'s booking`}>
                      <Pencil size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          <button
            className="sc-btn"
            style={{ ...styles.primaryBtn, width: '100%', justifyContent: 'center' }}
            onClick={() => { setDayModalDate(null); openFormForDate(dayModalDate); }}
          >
            <Plus size={16} /> Book this date
          </button>
        </Modal>
      )}

      {/* Booking form modal */}
      {showForm && (
        <Modal onClose={() => setShowForm(false)}>
          <div style={styles.modalHeaderRow}>
            <h3 style={styles.modalTitle}>
              <Sparkles size={17} color="#A85423" style={{ marginRight: 6, verticalAlign: -3 }} />
              {editingId ? 'Edit this booking' : 'Book your date(s)'}
            </h3>
            <button style={styles.modalClose} onClick={() => setShowForm(false)}><X size={18} /></button>
          </div>
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Field label="Your name">
              <input style={styles.input} value={formName} onChange={e => setFormName(e.target.value)} placeholder="e.g. Rhea & Kabir" autoFocus />
            </Field>

            {!editingId && formRows.length > 1 && (
              <p style={styles.hintText}>Booking {formRows.length} functions together for {formName.trim() || 'this name'}.</p>
            )}

            {formRows.map((row, idx) => (
              <div key={row.rowId} style={styles.formRowCard}>
                {!editingId && formRows.length > 1 && (
                  <div style={styles.formRowHeader}>
                    <span style={styles.formRowLabel}>Function {idx + 1}</span>
                    <button type="button" style={styles.rowRemoveBtn} onClick={() => removeRow(row.rowId)} aria-label="Remove this function">
                      <Trash2 size={13} />
                    </button>
                  </div>
                )}
                <Field label="Function">
                  <select style={styles.input} value={row.functionType} onChange={e => updateRow(row.rowId, { functionType: e.target.value })}>
                    {FUNCTION_TYPES.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
                  </select>
                </Field>
                <Field label="City / Venue">
                  <input style={styles.input} value={row.venue} onChange={e => updateRow(row.rowId, { venue: e.target.value })} placeholder="e.g. Udaipur — Taj Lake Palace" />
                </Field>
                <div style={{ display: 'flex', gap: 12 }}>
                  <Field label="Start date" style={{ flex: 1 }}>
                    <input type="date" style={styles.input} value={row.startDate} onChange={e => updateRow(row.rowId, { startDate: e.target.value })} />
                  </Field>
                  <Field label="End date" style={{ flex: 1 }}>
                    <input type="date" style={styles.input} value={row.endDate} onChange={e => updateRow(row.rowId, { endDate: e.target.value })} />
                  </Field>
                </div>
              </div>
            ))}

            {!editingId && (
              <button type="button" className="sc-btn" style={styles.addRowBtn} onClick={addRow}>
                <Plus size={14} /> Add another function / date range
              </button>
            )}

            <p style={styles.hintText}>Single-day function? Just set the same start and end date.</p>
            {formError && <div style={styles.formError}><AlertTriangle size={14} /> {formError}</div>}
            <button type="submit" className="sc-btn" style={{ ...styles.primaryBtn, justifyContent: 'center', marginTop: 4 }}>
              <Check size={16} /> {editingId ? 'Save changes' : 'Confirm booking'}
            </button>
          </form>
        </Modal>
      )}

      {/* Conflict confirmation modal */}
      {conflictWarning && pendingSubmission && (
        <Modal onClose={() => { setConflictWarning(null); setPendingSubmission(null); }}>
          <div style={styles.modalHeaderRow}>
            <h3 style={{ ...styles.modalTitle, color: '#C0392B' }}><AlertTriangle size={17} style={{ marginRight: 6, verticalAlign: -3 }} />Heads up — dates overlap</h3>
          </div>
          <p style={styles.mutedText}>
            {pendingSubmission.length > 1 ? 'Some of these dates' : fmtRangePretty(pendingSubmission[0].startDate, pendingSubmission[0].endDate)} already {conflictWarning.length > 1 ? 'have' : 'has'} {conflictWarning.length} other booking{conflictWarning.length > 1 ? 's' : ''}:
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, margin: '12px 0 18px' }}>
            {conflictWarning.map(b => {
              const meta = fnMeta(b.functionType);
              return (
                <div key={b.id} style={{ ...styles.bookingRow, borderLeft: `4px solid ${meta.color}`, padding: '10px 12px' }}>
                  <div style={styles.bookingRowTitle}>
                    <span style={{ fontWeight: 700 }}>{b.name}</span>
                    <span style={{ ...styles.fnBadge, background: meta.bg, color: meta.color }}>{meta.label}</span>
                  </div>
                  <div style={styles.bookingRowMeta}><MapPin size={13} /> {b.venue}</div>
                </div>
              );
            })}
          </div>
          <p style={styles.hintText}>You can still book — it'll just show as a clash on the calendar so everyone can sort it out.</p>
          <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
            <button className="sc-btn" style={styles.secondaryBtn} onClick={() => { setConflictWarning(null); setPendingSubmission(null); }}>
              Let me change dates
            </button>
            <button className="sc-btn" style={{ ...styles.primaryBtn, flex: 1, justifyContent: 'center' }} onClick={() => finalizeBooking(pendingSubmission)}>
              Book anyway
            </button>
          </div>
        </Modal>
      )}

      {/* Toast */}
      {toast && (
        <div style={{ ...styles.toast, background: toast.kind === 'success' ? '#2F6B4F' : '#A85423' }}>
          {toast.msg}
        </div>
      )}

      <footer style={styles.footer}>Made for one very busy wedding season 💛</footer>
    </div>
  );
}

// ---------- Small subcomponents ----------

function Stat({ label, value, warn }) {
  return (
    <div style={styles.statBox}>
      <div style={{ ...styles.statValue, color: warn && value > 0 ? '#F08A6C' : '#FBF7EE' }}>{value}</div>
      <div style={styles.statLabel}>{label}</div>
    </div>
  );
}

function Field({ label, children, style }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 13, color: '#5C5343', ...style }}>
      {label}
      {children}
    </label>
  );
}

function Modal({ children, onClose }) {
  return (
    <div style={styles.modalOverlay} onClick={onClose}>
      <div style={styles.modalCard} onClick={e => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

// ---------- Styles ----------

const styles = {
  page: {
    minHeight: '100vh',
    background: '#FAF6EE',
    fontFamily: "'Inter', -apple-system, 'Segoe UI', system-ui, sans-serif",
    color: '#231F1A',
    paddingBottom: 40,
  },
  hero: {
    position: 'relative',
    overflow: 'hidden',
    background: 'radial-gradient(120% 140% at 15% -10%, #2E2013 0%, #17130E 55%, #0F0D0A 100%)',
    color: '#FBF7EE',
    padding: 'clamp(48px, 8vw, 84px) 24px clamp(40px, 6vw, 64px)',
  },
  heroGlow: {
    position: 'absolute',
    inset: '-20%',
    zIndex: 0,
    pointerEvents: 'none',
    backgroundImage: [
      'radial-gradient(340px 340px at 12% 20%, rgba(47,107,79,0.35), transparent 70%)',
      'radial-gradient(300px 300px at 32% 75%, rgba(184,134,11,0.30), transparent 70%)',
      'radial-gradient(360px 360px at 62% 15%, rgba(139,58,158,0.28), transparent 70%)',
      'radial-gradient(320px 320px at 80% 60%, rgba(192,57,43,0.28), transparent 70%)',
      'radial-gradient(300px 300px at 95% 20%, rgba(31,92,139,0.26), transparent 70%)',
    ].join(', '),
    filter: 'blur(10px)',
  },
  heroInner: { position: 'relative', zIndex: 1, maxWidth: 900, margin: '0 auto' },
  heroTitleWrap: { display: 'flex', flexDirection: 'column', gap: 14 },
  heroEyebrow: {
    display: 'inline-flex', alignItems: 'center', gap: 7, alignSelf: 'flex-start',
    background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.14)',
    borderRadius: 999, padding: '6px 14px 6px 10px', fontSize: 12, fontWeight: 600,
    letterSpacing: 0.3, color: '#F0DCB8',
  },
  h1: {
    fontFamily: "'Fraunces', Georgia, serif",
    fontWeight: 600,
    fontSize: 'clamp(34px, 6vw, 54px)',
    lineHeight: 1.05,
    letterSpacing: '-0.01em',
    margin: 0,
    background: 'linear-gradient(180deg, #FFFDF8 0%, #EDE0C6 100%)',
    WebkitBackgroundClip: 'text',
    backgroundClip: 'text',
    color: 'transparent',
  },
  statRow: { maxWidth: 900, margin: '32px auto 0', display: 'flex', gap: 12, position: 'relative', zIndex: 1 },
  statBox: {
    background: 'rgba(255,255,255,0.06)', backdropFilter: 'blur(10px)',
    border: '1px solid rgba(255,255,255,0.12)', borderRadius: 16,
    padding: '16px 20px', flex: 1, textAlign: 'left',
  },
  statValue: { fontSize: 30, fontWeight: 700, fontFamily: "'Fraunces', Georgia, serif", lineHeight: 1 },
  statLabel: { fontSize: 11.5, opacity: 0.65, marginTop: 6, textTransform: 'uppercase', letterSpacing: 0.6, fontWeight: 500 },
  storageWarnBanner: {
    background: '#FDECEA', color: '#C0392B', fontSize: 13, padding: '8px 20px',
    display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'center',
  },
  main: { maxWidth: 900, margin: '0 auto', padding: '28px 20px 0' },
  viewToggleRow: { display: 'inline-flex', gap: 3, marginBottom: 20, background: '#F1EADA', padding: 4, borderRadius: 12, border: '1px solid #EFE7D6' },
  viewToggleBtn: { display: 'flex', alignItems: 'center', gap: 6, background: 'transparent', color: '#7A6F58', border: 'none', borderRadius: 9, padding: '8px 16px', fontSize: 13, fontWeight: 600, cursor: 'pointer' },
  viewToggleBtnActive: { background: '#231F1A', color: '#fff', boxShadow: '0 2px 6px rgba(35,31,26,0.2)' },
  overviewWrap: { display: 'flex', flexDirection: 'column', gap: 24 },
  overviewHint: { fontSize: 12.5, color: '#8A8069', margin: '0 0 4px' },
  overviewYearCard: { background: '#fff', borderRadius: 20, padding: 20, boxShadow: '0 8px 30px rgba(35,31,26,0.06)', border: '1px solid #F0E9D8' },
  overviewYearTitle: { fontFamily: "'Fraunces', Georgia, serif", fontWeight: 600, fontSize: 20, margin: '0 0 14px', letterSpacing: '-0.01em' },
  overviewMonthGrid: { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 9 },
  overviewMonthTile: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, borderRadius: 12, padding: '13px 6px', cursor: 'pointer', fontFamily: 'inherit' },
  overviewMonthName: { fontSize: 11, fontWeight: 700, color: '#8A8069', textTransform: 'uppercase', letterSpacing: 0.4 },
  overviewMonthCount: { fontSize: 21, fontWeight: 700, color: '#231F1A', fontFamily: "'Fraunces', Georgia, serif" },
  overviewClashRow: { display: 'flex', alignItems: 'center', gap: 3, fontSize: 10, fontWeight: 700, color: '#C0392B', marginTop: 2 },
  controlsRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 18 },
  monthNav: { display: 'flex', alignItems: 'center', gap: 8 },
  iconBtn: { background: '#fff', border: '1px solid #EFE7D6', borderRadius: 10, width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' },
  monthLabel: { fontSize: 19, fontWeight: 600, minWidth: 160, textAlign: 'center', fontFamily: "'Fraunces', Georgia, serif", letterSpacing: '-0.01em' },
  todayBtn: { background: '#fff', border: '1px solid #EFE7D6', borderRadius: 10, padding: '8px 14px', fontSize: 12.5, cursor: 'pointer', color: '#5C5343', fontWeight: 500 },
  primaryBtn: { display: 'flex', alignItems: 'center', gap: 6, background: 'linear-gradient(180deg, #C46A2E 0%, #A85423 100%)', color: '#fff', border: 'none', borderRadius: 999, padding: '11px 20px', fontSize: 14, fontWeight: 600, cursor: 'pointer', boxShadow: '0 4px 14px rgba(168,84,35,0.32)' },
  secondaryBtn: { background: '#fff', color: '#5C5343', border: '1px solid #DDD3BC', borderRadius: 999, padding: '11px 20px', fontSize: 14, fontWeight: 600, cursor: 'pointer' },
  legendRow: { display: 'flex', flexWrap: 'wrap', gap: 7, marginBottom: 22 },
  legendChip: { border: '1.5px solid', borderRadius: 999, padding: '6px 13px', fontSize: 12, fontWeight: 600, cursor: 'pointer' },
  loadingBox: { textAlign: 'center', padding: 60, color: '#8A8069', fontSize: 14 },
  calendarCard: { background: '#fff', borderRadius: 20, padding: 16, boxShadow: '0 8px 30px rgba(35,31,26,0.06)', border: '1px solid #F0E9D8' },
  weekHeaderRow: { display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', marginBottom: 6 },
  weekHeaderCell: { textAlign: 'center', fontSize: 11.5, fontWeight: 700, color: '#B0A588', textTransform: 'uppercase', letterSpacing: 0.5, padding: '4px 0' },
  gridWrap: { display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 5 },
  emptyCell: { minHeight: 76 },
  dayCell: { minHeight: 76, borderRadius: 11, padding: '6px 6px', display: 'flex', flexDirection: 'column', gap: 3, transition: 'background 0.12s ease' },
  dayCellTop: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
  dayNum: { fontSize: 12.5, fontWeight: 700 },
  chipsWrap: { display: 'flex', flexDirection: 'column', gap: 2 },
  chip: { fontSize: 9.5, fontWeight: 600, borderRadius: 5, padding: '2px 4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  moreChip: { fontSize: 9, color: '#8A8069', fontWeight: 600, paddingLeft: 4 },
  listSection: { marginTop: 34 },
  listHeading: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 19, fontWeight: 600, fontFamily: "'Fraunces', Georgia, serif", marginBottom: 14, letterSpacing: '-0.01em' },
  emptyState: { background: '#fff', border: '1px dashed #DDD3BC', borderRadius: 16, padding: 34, textAlign: 'center', color: '#8A8069', fontSize: 13.5 },
  bookingList: { display: 'flex', flexDirection: 'column', gap: 8 },
  bookingRow: { background: '#fff', borderRadius: 14, padding: '14px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', boxShadow: '0 2px 10px rgba(35,31,26,0.04)', border: '1px solid #F5F0E4' },
  bookingRowMain: { display: 'flex', flexDirection: 'column', gap: 4 },
  bookingRowTitle: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  bookingRowMeta: { display: 'flex', alignItems: 'center', gap: 4, fontSize: 12.5, color: '#8A8069' },
  fnBadge: { fontSize: 10.5, fontWeight: 700, borderRadius: 999, padding: '2px 9px' },
  clashBadge: { fontSize: 10, fontWeight: 700, color: '#C0392B', background: '#FDECEA', borderRadius: 999, padding: '2px 9px', display: 'flex', alignItems: 'center', gap: 3 },
  deleteBtn: { background: 'transparent', border: 'none', color: '#B0A588', cursor: 'pointer', padding: 6, borderRadius: 8 },
  iconActionBtn: { background: 'transparent', border: 'none', color: '#8A8069', cursor: 'pointer', padding: 6, borderRadius: 8 },
  formRowCard: { border: '1px solid #EFE7D6', borderRadius: 14, padding: 14, display: 'flex', flexDirection: 'column', gap: 12, background: '#FCFAF3' },
  formRowHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
  formRowLabel: { fontSize: 12, fontWeight: 700, color: '#A85423', textTransform: 'uppercase', letterSpacing: 0.4 },
  rowRemoveBtn: { background: 'transparent', border: 'none', color: '#C0392B', cursor: 'pointer', padding: 4, borderRadius: 6, display: 'flex', alignItems: 'center' },
  addRowBtn: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, background: '#fff', color: '#A85423', border: '1.5px dashed #DDD3BC', borderRadius: 12, padding: '10px 14px', fontSize: 13, fontWeight: 600, cursor: 'pointer' },
  modalOverlay: { position: 'fixed', inset: 0, background: 'rgba(23,19,14,0.55)', backdropFilter: 'blur(2px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16, animation: 'floatIn 0.15s ease' },
  modalCard: { background: '#FBF7EE', borderRadius: 22, padding: 24, maxWidth: 440, width: '100%', maxHeight: '85vh', overflowY: 'auto', animation: 'popIn 0.18s ease', boxShadow: '0 20px 60px rgba(0,0,0,0.28)' },
  modalHeaderRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  modalTitle: { fontFamily: "'Fraunces', Georgia, serif", fontWeight: 600, fontSize: 20, margin: 0, letterSpacing: '-0.01em' },
  modalClose: { background: 'transparent', border: 'none', cursor: 'pointer', color: '#8A8069' },
  mutedText: { fontSize: 13.5, color: '#5C5343', lineHeight: 1.5 },
  hintText: { fontSize: 12, color: '#8A8069', margin: 0 },
  input: { border: '1px solid #DDD3BC', borderRadius: 10, padding: '10px 12px', fontSize: 14, background: '#fff', color: '#231F1A', outline: 'none' },
  formError: { display: 'flex', alignItems: 'center', gap: 6, color: '#C0392B', fontSize: 12.5, background: '#FDECEA', borderRadius: 10, padding: '9px 11px' },
  toast: { position: 'fixed', bottom: 20, left: '50%', transform: 'translateX(-50%)', color: '#fff', padding: '12px 22px', borderRadius: 999, fontSize: 13.5, fontWeight: 600, boxShadow: '0 10px 30px rgba(0,0,0,0.25)', zIndex: 1100, maxWidth: '90%', textAlign: 'center' },
  footer: { textAlign: 'center', fontSize: 12, color: '#B0A588', marginTop: 34 },
};
