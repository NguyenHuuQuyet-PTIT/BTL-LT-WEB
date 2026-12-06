import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { ArrowDown, Search, SlidersHorizontal } from "lucide-react";
import { readCourtCatalog } from "../lib/court-catalog";
import { today } from "../lib/format";
import { CourtCard, ErrorNotice, LoadingCards } from "../components/Common";
import HeroScene from "../components/HeroScene";
import CityPicker from "../components/CityPicker";
import DatePicker from "../components/DatePicker";
import { useWeatherContext } from "../components/WeatherContext";

let savedHomeState = null;

const sports = [
  "Tất cả",
  "Cầu lông",
  "Bóng đá",
  "Tennis",
  "Pickleball",
  "Bóng rổ",
];
const initial = {
  q: "",
  sport: "",
  city: "",
  date: today(),
  priceRange: "",
  sort: "newest",
  availableOnly: false,
};

const PRICE_RANGES = [
  { value: "", label: "Tất cả mức giá" },
  { value: "0-120000", label: "Dưới 120.000 đ / giờ" },
  { value: "120000-250000", label: "120.000 – 250.000 đ / giờ" },
  { value: "250000-", label: "Trên 250.000 đ / giờ" },
];

export default function Home() {
  const { setContext: setWeatherContext } = useWeatherContext();
  const location = useLocation();
  const navigationType = useNavigationType();
  const [restoreSnapshot] = useState(() =>
    !location.state?.resetTop &&
    (navigationType === "POP" || Boolean(location.state?.restoreHome)) &&
    savedHomeState
      ? savedHomeState
      : null,
  );
  const [draft, setDraft] = useState(() => restoreSnapshot?.draft ?? initial);
  const [filters, setFilters] = useState(() => restoreSnapshot?.filters ?? initial);
  const [page, setPage] = useState(() => restoreSnapshot?.page ?? 1);
  const [result, setResult] = useState(
    () => restoreSnapshot?.result ?? { courts: [], total: 0, pages: 0 },
  );
  const [loading, setLoading] = useState(() => !restoreSnapshot?.result);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const introRef = useRef(null);
  const catalogRef = useRef(null);
  const scrollYRef = useRef(restoreSnapshot?.scrollY ?? 0);
  const queryKey = JSON.stringify({ filters, page });
  const resultKeyRef = useRef(restoreSnapshot?.resultKey);
  const latestRef = useRef({ draft, filters, page, result });
  latestRef.current = { draft, filters, page, ...(resultKeyRef.current === queryKey && { result, resultKey: queryKey }) };

  useEffect(() => {
    setWeatherContext({ city: draft.city, district: "", date: draft.date || today(), courtId: "", courtName: "", sport: draft.sport });
  }, [draft.city, draft.date, draft.sport, setWeatherContext]);

  useLayoutEffect(() => {
    if (location.state?.resetTop) {
      window.scrollTo({ top: 0, behavior: "instant" });
      return;
    }
    if (location.hash === "#danh-sach-san" && navigationType !== "POP") return;
    if (restoreSnapshot) {
      window.scrollTo({ top: restoreSnapshot.scrollY, behavior: "instant" });
    } else if (location.state?.restoreHome) {
      document.getElementById("tim-san")?.scrollIntoView({ behavior: "instant" });
    }
  }, []);

  useLayoutEffect(() => {
    if (location.hash !== "#danh-sach-san" || (navigationType === "POP" && restoreSnapshot)) return;
    const catalog = catalogRef.current;
    catalog?.scrollIntoView({ behavior: "instant" });
    if (navigationType !== "POP") catalog?.focus({ preventScroll: true });
  }, [location.hash, location.key, navigationType, restoreSnapshot]);

  useEffect(() => {
    const intro = introRef.current;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    function update() {
      frame = 0;
      if (!intro?.isConnected) return;
      scrollYRef.current = window.scrollY;
      const travel = intro.offsetHeight - intro.firstElementChild.offsetHeight;
      const progress = !motion.matches && travel > 0 ? Math.max(0, Math.min(1, -intro.getBoundingClientRect().top / travel)) : 0;
      intro.style.setProperty("--intro-progress", progress.toFixed(3));
    }
    function onScroll() {
      if (!intro?.isConnected) return;
      scrollYRef.current = window.scrollY;
      if (!frame) frame = requestAnimationFrame(update);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    motion.addEventListener("change", onScroll);
    update();
    return () => {
      savedHomeState = {
        ...latestRef.current,
        scrollY: scrollYRef.current,
      };
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      motion.removeEventListener("change", onScroll);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const silent = reload === 0 && resultKeyRef.current === queryKey;
    if (!silent) setLoading(true);
    setError("");
    const query = new URLSearchParams({ page: String(page), limit: "12" });
    for (const key of ["q", "sport", "city"])
      if (filters[key]) query.set(key, filters[key]);
    if (filters.priceRange) {
      const [minPrice, maxPrice] = filters.priceRange.split("-");
      if (minPrice) query.set("minPrice", minPrice);
      if (maxPrice) query.set("maxPrice", maxPrice);
    }
    if (filters.sort && filters.sort !== "newest") query.set("sort", filters.sort);
    if (filters.availableOnly) {
      query.set("availableOnly", "1");
      if (filters.date) query.set("date", filters.date);
    }
    readCourtCatalog(query, signal)
      .then((data) => {
        if (!signal.aborted) {
          resultKeyRef.current = queryKey;
          setResult(data);
        }
      })
      .catch((err) => {
        if (!signal.aborted && !silent) setError(err.message);
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [filters, page, queryKey, reload]);

  useEffect(() => {
    if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const elements = document.querySelectorAll(".home-discovery .search-container, .home-discovery .section-heading, .home-discovery .sport-filters, .home-discovery .catalog-toolbar, .home-discovery .court-card, .home-discovery .pagination, .home-discovery .empty-state");
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-revealed");
          observer.unobserve(entry.target);
        }
      }
    }, { rootMargin: "0px 0px -5% 0px", threshold: 0.05 });
    elements.forEach((element) => {
      element.classList.add("reveal-ready");
      observer.observe(element);
    });
    return () => observer.disconnect();
  }, [loading, result, error]);

  function search(event) {
    event.preventDefault();
    const sameFilters = Object.keys(initial).every((key) => filters[key] === draft[key]);
    setPage(1);
    if (!sameFilters) setFilters({ ...draft });
    else if (page === 1 && (error || filters.availableOnly)) setReload((value) => value + 1);
  }
  function updateImmediate(patch) {
    setDraft((value) => ({ ...value, ...patch }));
    setFilters((value) => ({ ...value, ...patch }));
    setPage(1);
  }
  function chooseSport(sport) {
    updateImmediate({ sport: sport === "Tất cả" ? "" : sport });
  }
  function clearFilters() {
    setDraft(initial);
    setFilters(initial);
    setPage(1);
  }
  const hasActiveFilters = Boolean(
    filters.q ||
      filters.sport ||
      filters.city ||
      filters.priceRange ||
      filters.sort !== "newest" ||
      filters.availableOnly,
  );

  return (
    <div className="home-page page-enter">
      <section className="hero-wrap" ref={introRef} aria-label="Giới thiệu Mân Đàn.FC">
        <div className="hero">
          <HeroScene />
          <a className="intro-skip" href="#tim-san">Bỏ qua <span aria-hidden="true">↗</span></a>
          <div className="container hero-content">
            <h1>
              Tìm sân phù hợp,<br /><span>hẹn cuộc chơi.</span>
            </h1>
            <p>Khám phá những địa điểm thể thao dành cho bạn và bắt đầu cuộc hẹn tiếp theo.</p>
          </div>
          <a className="hero-scroll" href="#tim-san"><span>KÉO XUỐNG ĐỂ KHÁM PHÁ</span><ArrowDown size={16} /></a>
        </div>
      </section>
      <section className="home-discovery" id="tim-san" aria-label="Tìm kiếm sân">
        <div className="container search-container">
          <form className="search-bar" onSubmit={search}>
            <label className="search-field">
              <Search size={21} />
              <span>
                <small>Tìm sân</small>
                <input
                  value={draft.q}
                  onChange={(event) =>
                    setDraft({ ...draft, q: event.target.value })
                  }
                  placeholder="Tên sân, địa điểm..."
                />
              </span>
            </label>
            <CityPicker value={draft.city} onChange={(city) => setDraft((current) => ({ ...current, city }))} />
            <DatePicker value={draft.date} min={today()} onChange={(date) => setDraft((current) => ({ ...current, date }))} />
            <button
              className="button button-primary search-submit"
              type="submit"
            >
              <Search size={18} /> Tìm sân
            </button>
          </form>
        </div>
      <div className="container catalog-section" id="danh-sach-san" ref={catalogRef} tabIndex={-1}>
        <div className="section-heading">
          <div>
            <h2>Sân dành cho bạn</h2>
            <p>
              {loading
                ? "Đang tìm những sân phù hợp..."
                : error
                  ? "Danh sách sân chưa thể tải."
                  : `Tìm thấy ${result.total} sân phù hợp với bạn.`}
            </p>
          </div>
          <span className="catalog-decoration">
            <SlidersHorizontal size={18} /> Chọn môn thể thao
          </span>
        </div>
        <div
          className="sport-filters"
          role="group"
          aria-label="Lọc theo môn thể thao"
        >
          {sports.map((sport) => (
            <button
              key={sport}
              className={`sport-filter ${(filters.sport || "Tất cả") === sport ? "selected" : ""}`}
              onClick={() => chooseSport(sport)}
              aria-pressed={(filters.sport || "Tất cả") === sport}
            >
              {sport}
            </button>
          ))}
        </div>
        <div className="catalog-toolbar">
          <label className="toolbar-select">
            <span>Khoảng giá</span>
            <select
              aria-label="Khoảng giá"
              value={filters.priceRange}
              onChange={(event) => updateImmediate({ priceRange: event.target.value })}
            >
              {PRICE_RANGES.map((item) => (
                <option key={item.value || "all"} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="toolbar-select">
            <span>Sắp xếp</span>
            <select
              aria-label="Sắp xếp"
              value={filters.sort}
              onChange={(event) => updateImmediate({ sort: event.target.value })}
            >
              <option value="newest">Mới nhất</option>
              <option value="price_asc">Giá thấp đến cao</option>
              <option value="price_desc">Giá cao đến thấp</option>
            </select>
          </label>
          <label className="toolbar-check">
            <input
              type="checkbox"
              checked={filters.availableOnly}
              onChange={(event) => updateImmediate({ availableOnly: event.target.checked })}
            />
            <span>Có khung giờ chọn được trong ngày</span>
          </label>
          {hasActiveFilters && (
            <button
              type="button"
              className="text-link toolbar-clear"
              onClick={clearFilters}
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
        {error ? (
          <ErrorNotice
            message={error}
            onRetry={() => setReload((value) => value + 1)}
          />
        ) : loading ? (
          <LoadingCards />
        ) : result.courts.length ? (
          <>
            <div className="court-grid">
              {result.courts.map((court) => (
                <CourtCard key={court._id} court={court} date={filters.date} />
              ))}
            </div>
            {result.pages > 1 && (
              <div className="pagination">
                <button
                  className="button button-secondary"
                  onClick={() => {
                    setPage((value) => value - 1);
                    document.getElementById("danh-sach-san")?.scrollIntoView({ behavior: "smooth" });
                  }}
                  disabled={page <= 1}
                >
                  Trang trước
                </button>
                <span>
                  Trang {page} / {result.pages}
                </span>
                <button
                  className="button button-secondary"
                  onClick={() => {
                    setPage((value) => value + 1);
                    document.getElementById("danh-sach-san")?.scrollIntoView({ behavior: "smooth" });
                  }}
                  disabled={page >= result.pages}
                >
                  Trang sau
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="empty-state">
            <span className="empty-icon">
              <Search size={25} />
            </span>
            <h3>Chưa tìm thấy sân phù hợp</h3>
            <p>Thử thay đổi môn thể thao, khu vực hoặc từ khóa tìm kiếm.</p>
            <button
              className="button button-secondary"
              onClick={clearFilters}
            >
              Xóa bộ lọc
            </button>
          </div>
        )}
      </div>
      </section>
    </div>
  );
}
