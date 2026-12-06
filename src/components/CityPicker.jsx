import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, MapPin } from "lucide-react";
import { api } from "../lib/api";
import "./CityPicker.css";

export default function CityPicker({ value, onChange, fixedOptions, allLabel = "Tất cả khu vực", optionsLabel = "Tỉnh thành có sân" }) {
  const [cities, setCities] = useState([]);
  const [status, setStatus] = useState("loading");
  const [reload, setReload] = useState(0);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const wrapper = useRef(null);
  const trigger = useRef(null);
  const list = useRef(null);
  const id = useId();
  const options = fixedOptions ?? ["", ...cities];

  useEffect(() => {
    if (fixedOptions) return;
    let active = true;
    setStatus("loading");
    api("/courts/cities")
      .then((result) => {
        if (!active) return;
        setCities(Array.isArray(result.cities) ? result.cities : []);
        setStatus("ready");
      })
      .catch(() => { if (active) setStatus("error"); });
    return () => { active = false; };
  }, [fixedOptions, reload]);

  useEffect(() => {
    function closeOutside(event) {
      if (!wrapper.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);

  useEffect(() => {
    if (open) list.current?.querySelector(`[data-index="${highlight}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, highlight]);

  function showOptions() {
    setHighlight(Math.max(0, options.indexOf(value)));
    setOpen(true);
  }
  function choose(city) {
    onChange(city);
    setOpen(false);
    trigger.current?.focus();
  }
  function onKeyDown(event) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) showOptions();
      else setHighlight((current) => Math.max(0, Math.min(options.length - 1, current + (event.key === "ArrowDown" ? 1 : -1))));
    } else if (open && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      choose(options[highlight]);
    } else if (open && event.key === "Escape") {
      if (fixedOptions) {
        event.preventDefault();
        event.stopPropagation();
      }
      setOpen(false);
    } else if (open && (event.key === "Home" || event.key === "End")) {
      event.preventDefault();
      setHighlight(event.key === "Home" ? 0 : options.length - 1);
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  }

  return (
    <div className={fixedOptions ? "city-picker" : "search-field city-picker"} ref={wrapper}>
      <button ref={trigger} className="city-picker-trigger" type="button" role="combobox"
        aria-label={`Khu vực: ${value || allLabel}`} aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-activedescendant={open ? `${id}-option-${highlight}` : undefined}
        onClick={() => open ? setOpen(false) : showOptions()} onKeyDown={onKeyDown}>
        <MapPin size={21} aria-hidden="true" />
        <span className="city-picker-field"><small>Khu vực</small><strong>{value || allLabel}</strong></span>
        <ChevronDown size={17} aria-hidden="true" className="city-picker-chevron" />
      </button>
      {open && <div className="city-picker-popover">
        <p>CHỌN TỈNH / THÀNH PHỐ</p>
        <div ref={list} id={`${id}-list`} role="listbox" aria-label={optionsLabel}>
          {options.map((city, index) => (
            <button key={city || "all"} id={`${id}-option-${index}`} data-index={index}
              type="button" role="option" tabIndex={fixedOptions ? -1 : undefined} aria-selected={value === city}
              className={index === highlight ? "is-highlighted" : ""}
              onMouseEnter={() => setHighlight(index)} onClick={() => choose(city)}>
              <MapPin size={15} aria-hidden="true" /> {city || allLabel}
              {fixedOptions && value === city && <Check className="city-picker-check" size={16} aria-hidden="true" />}
            </button>
          ))}
        </div>
        {!fixedOptions && status === "loading" && <div className="city-picker-empty">Đang tải danh sách khu vực...</div>}
        {!fixedOptions && status === "error" && <div className="city-picker-empty">Không tải được danh sách. <button type="button" onClick={() => setReload((v) => v + 1)}>Thử lại</button></div>}
        {!fixedOptions && status === "ready" && !cities.length && <div className="city-picker-empty">Chưa có khu vực nào có sân.</div>}
      </div>}
    </div>
  );
}
