import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { formatDate } from "../lib/format";
import "./DatePicker.css";

const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

function parseDate(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function moveDays(value, days) {
  const date = parseDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return isoDate(date);
}

function monthStart(value, offset = 0) {
  const date = parseDate(value);
  return isoDate(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1)));
}

export default function DatePicker({ value, min, onChange }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => monthStart(value || min));
  const [focusDate, setFocusDate] = useState(value || min);
  const container = useRef(null);
  const trigger = useRef(null);
  const panel = useRef(null);

  useEffect(() => {
    if (value && value < min) onChange(min);
  }, [value, min, onChange]);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => panel.current?.scrollIntoView({ block: "nearest", behavior: "instant" }));
    const onOutside = (event) => {
      if (!container.current?.contains(event.target)) setOpen(false);
    };
    const onEscape = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("keydown", onEscape);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("keydown", onEscape);
    };
  }, [open]);

  const first = parseDate(month);
  const monthLabel = `Tháng ${first.getUTCMonth() + 1} ${first.getUTCFullYear()}`;
  const offset = (first.getUTCDay() + 6) % 7;
  const cells = Array.from({ length: 42 }, (_, index) => moveDays(month, index - offset));
  const previousDisabled = month <= monthStart(min);

  function focusDay(date) {
    const target = date < min ? min : date;
    setMonth(monthStart(target));
    setFocusDate(target);
    requestAnimationFrame(() => panel.current?.querySelector(`[data-date="${target}"]`)?.focus());
  }

  function moveMonth(offset) {
    const nextMonth = monthStart(month, offset);
    const nextFocus = nextMonth < monthStart(min) ? min : nextMonth < min ? min : nextMonth;
    setMonth(monthStart(nextFocus));
    setFocusDate(nextFocus);
  }

  function onDayKeyDown(event, date) {
    const weekday = (parseDate(date).getUTCDay() + 6) % 7;
    const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday };
    if (event.key in steps) {
      event.preventDefault();
      focusDay(moveDays(date, steps[event.key]));
    } else if (event.key === "PageUp" || event.key === "PageDown") {
      event.preventDefault();
      const target = parseDate(date);
      const day = target.getUTCDate();
      const newMonth = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + (event.key === "PageUp" ? -1 : 1), 1));
      const lastDay = new Date(Date.UTC(newMonth.getUTCFullYear(), newMonth.getUTCMonth() + 1, 0)).getUTCDate();
      newMonth.setUTCDate(Math.min(day, lastDay));
      focusDay(isoDate(newMonth));
    }
  }

  function choose(date) {
    if (date < min) return;
    onChange(date);
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div className="search-field search-date datepicker-field" ref={container}>
      <button
        ref={trigger}
        type="button"
        className="datepicker-trigger"
        aria-label={`Ngày dự kiến, ${formatDate(value)}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          const selected = value && value >= min ? value : min;
          setMonth(monthStart(selected));
          setFocusDate(selected);
          setOpen((current) => !current);
        }}
      >
        <CalendarDays size={21} aria-hidden="true" />
        <span className="datepicker-trigger-copy"><small>Ngày dự kiến</small><strong>{formatDate(value)}</strong></span>
      </button>
      {open && (
        <div ref={panel} className="datepicker-popover" role="dialog" aria-label="Chọn ngày dự kiến">
          <div className="datepicker-heading">
            <div><small>CHỌN NGÀY CHƠI</small><strong aria-live="polite">{monthLabel}</strong></div>
            <div className="datepicker-nav">
              <button type="button" aria-label="Tháng trước" disabled={previousDisabled} onClick={() => moveMonth(-1)}><ChevronLeft size={17} /></button>
              <button type="button" aria-label="Tháng sau" onClick={() => moveMonth(1)}><ChevronRight size={17} /></button>
            </div>
          </div>
          <div className="datepicker-weekdays" aria-hidden="true">
            {WEEKDAYS.map((day) => <div key={day}>{day}</div>)}
          </div>
          <div className="datepicker-grid" role="grid" aria-label={monthLabel}>
            {Array.from({ length: 6 }, (_, row) => (
              <div className="datepicker-week" role="row" key={row}>
                {cells.slice(row * 7, row * 7 + 7).map((date) => (
                  <button
                    type="button"
                    role="gridcell"
                    data-date={date}
                    key={date}
                    disabled={date < min}
                    tabIndex={date === focusDate ? 0 : -1}
                    aria-label={formatDate(date)}
                    aria-selected={date === value}
                    className={`datepicker-day${date.slice(0, 7) !== month.slice(0, 7) ? " outside" : ""}${date === min ? " today" : ""}${date === value ? " selected" : ""}`}
                    onClick={() => choose(date)}
                    onKeyDown={(event) => onDayKeyDown(event, date)}
                    onFocus={() => setFocusDate(date)}
                  >{parseDate(date).getUTCDate()}</button>
                ))}
              </div>
            ))}
          </div>
          <div className="datepicker-footer">
            <span>Dùng phím mũi tên để chọn ngày</span>
            <button type="button" onClick={() => choose(min)}>Hôm nay</button>
          </div>
        </div>
      )}
    </div>
  );
}
