import { useEffect, useState } from "react";
import { ArrowUpRight, CalendarDays, MapPin, Search, SlidersHorizontal } from "lucide-react";
import { api } from "../lib/api";
import { today } from "../lib/format";
import { CourtCard, ErrorNotice, LoadingCards } from "../components/Common";

const sports = [
  "Tất cả",
  "Cầu lông",
  "Bóng đá",
  "Tennis",
  "Pickleball",
  "Bóng rổ",
];
const initial = { q: "", sport: "", city: "", date: today() };

export default function Home() {
  const [draft, setDraft] = useState(initial);
  const [filters, setFilters] = useState(initial);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ courts: [], total: 0, pages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const query = new URLSearchParams({ page: String(page), limit: "9" });
    for (const key of ["q", "sport", "city"])
      if (filters[key]) query.set(key, filters[key]);
    api(`/courts?${query}`)
      .then((data) => {
        if (active) setResult(data);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters, page, reload]);

  function search(event) {
    event.preventDefault();
    setPage(1);
    setFilters({ ...draft });
  }
  function chooseSport(sport) {
    const next = sport === "Tất cả" ? "" : sport;
    setDraft((value) => ({ ...value, sport: next }));
    setFilters((value) => ({ ...value, sport: next }));
    setPage(1);
  }

  return (
    <div className="home-page page-enter">
      <section className="hero-wrap">
        <div
          className="hero"
          onPointerMove={(event) => {
            if (event.pointerType !== "mouse") return;
            const rect = event.currentTarget.getBoundingClientRect();
            event.currentTarget.style.setProperty("--pointer-x", `${((event.clientX - rect.left) / rect.width - 0.5) * 12}px`);
            event.currentTarget.style.setProperty("--pointer-y", `${((event.clientY - rect.top) / rect.height - 0.5) * 12}px`);
          }}
          onPointerLeave={(event) => {
            event.currentTarget.style.setProperty("--pointer-x", "0px");
            event.currentTarget.style.setProperty("--pointer-y", "0px");
          }}
        >
          <div className="hero-picture" aria-hidden="true" />
          <div className="hero-swoosh" aria-hidden="true" />
          <div className="hero-orbit" aria-hidden="true"><span /><span /><span /></div>
          <div className="container hero-content">
            <h1>
              Tìm sân phù hợp,<br /><span>hẹn cuộc chơi.</span>
            </h1>
            <p>Khám phá những địa điểm thể thao dành cho bạn và bắt đầu cuộc hẹn tiếp theo.</p>
            <a className="hero-action" href="#danh-sach-san">Khám phá sân <ArrowUpRight size={17} /></a>
          </div>
        </div>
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
            <label className="search-field">
              <MapPin size={21} />
              <span>
                <small>Khu vực</small>
                <input
                  value={draft.city}
                  onChange={(event) =>
                    setDraft({ ...draft, city: event.target.value })
                  }
                  placeholder="Thành phố"
                />
              </span>
            </label>
            <label className="search-field search-date">
              <CalendarDays size={21} />
              <span>
                <small>Ngày dự kiến</small>
                <input
                  type="date"
                  min={today()}
                  value={draft.date}
                  onChange={(event) =>
                    setDraft({ ...draft, date: event.target.value })
                  }
                />
              </span>
            </label>
            <button
              className="button button-primary search-submit"
              type="submit"
            >
              <Search size={18} /> Tìm sân
            </button>
          </form>
        </div>
      </section>
      <section className="container catalog-section" id="danh-sach-san">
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
                  onClick={() => setPage((value) => value - 1)}
                  disabled={page <= 1}
                >
                  Trang trước
                </button>
                <span>
                  Trang {page} / {result.pages}
                </span>
                <button
                  className="button button-secondary"
                  onClick={() => setPage((value) => value + 1)}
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
              onClick={() => {
                setDraft(initial);
                setFilters(initial);
                setPage(1);
              }}
            >
              Xóa bộ lọc
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
