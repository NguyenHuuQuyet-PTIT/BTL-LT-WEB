import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  BarChart3,
  CalendarClock,
  CalendarDays,
  Clock3,
  Lock,
  MapPin,
  Plus,
  RotateCcw,
  Store,
  TrendingUp,
  Unlock,
  Wallet,
} from "lucide-react";
import { api } from "../lib/api";
import {
  currentTimeLabel,
  formatDate,
  isFutureSlot,
  money,
  nextDays,
  time,
  today,
} from "../lib/format";
import { ConfirmDialog, CourtVisual, ErrorNotice } from "../components/Common";
import ManagementWelcome from "../components/ManagementWelcome";
import { RevenueDashboard } from "../components/RevenueDashboard";
import { useLiveData, useLiveRevenue } from "../lib/useLiveRevenue";
import { BookingTimeline } from "../components/BookingTimeline";
import { ManagementBookingsTable } from "../components/ManagementBookingsTable";

const sports = ["Cầu lông", "Bóng đá", "Tennis", "Pickleball", "Bóng rổ"];
const options = Array.from({ length: 49 }, (_, index) => index * 30);
const PRESET_AMENITIES = [
  "Bãi đỗ xe máy & ô tô",
  "Đèn LED chống chói",
  "Nước uống & căng-tin",
  "Phòng thay đồ & tắm",
  "Cho thuê vợt / bóng",
  "Wi-Fi miễn phí",
];
const initial = {
  name: "",
  sport: "Cầu lông",
  city: "",
  district: "",
  address: "",
  description: "",
  imageUrl: "",
  contactPhone: "",
  pricePerHour: "",
  openMinute: 360,
  closeMinute: 1320,
  subCourts: ["Sân 1"],
  priceRules: [],
  amenities: [],
};

export function OwnerCourts() {
  const [courts, setCourts] = useState([]);
  const [archivedCourts, setArchivedCourts] = useState([]);
  const [tab, setTab] = useState("active");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [remove, setRemove] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    api("/owner/courts")
      .then((data) => {
        if (active) {
          setCourts(data.courts || []);
          setArchivedCourts(data.archivedCourts || []);
        }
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
  }, [refresh]);
  async function archive() {
    setBusy(true);
    try {
      await api(`/courts/${remove._id}`, { method: "DELETE" });
      setRemove(null);
      setRefresh((value) => value + 1);
    } catch (err) {
      setRemove(null);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  async function restore(courtId) {
    setBusy(true);
    setError("");
    try {
      await api(`/owner/courts/${courtId}/restore`, { method: "PATCH" });
      setRefresh((value) => value + 1);
      setTab("active");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const visibleCourts = tab === "archived" ? archivedCourts : courts;
  return (
    <div className="container page-space page-enter">
      <div className="owner-header">
        <div className="page-heading">
          <p className="section-kicker">KHÔNG GIAN CHỦ SÂN</p>
          <h1>Quản lý sân</h1>
          <p>Theo dõi và cập nhật các sân của bạn.</p>
        </div>
        <div className="owner-header-actions">
          <Link className="button button-secondary" to="/owner/schedule">
            <CalendarClock size={17} /> Lịch &amp; khóa giờ
          </Link>
          <Link className="button button-secondary" to="/owner/stats">
            <BarChart3 size={17} /> Thống kê
          </Link>
          <Link className="button button-primary" to="/owner/courts/new">
            <Plus size={17} /> Thêm sân
          </Link>
        </div>
      </div>
      <div className="owner-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "active"}
          className={`owner-tab ${tab === "active" ? "active" : ""}`}
          onClick={() => setTab("active")}
        >
          Đang hoạt động ({courts.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "archived"}
          className={`owner-tab ${tab === "archived" ? "active" : ""}`}
          onClick={() => setTab("archived")}
        >
          Sân đã ẩn ({archivedCourts.length})
        </button>
      </div>
      {error && (
        <ErrorNotice
          message={error}
          onRetry={() => setRefresh((value) => value + 1)}
        />
      )}
      {loading ? (
        <div className="skeleton skeleton-detail" />
      ) : visibleCourts.length ? (
        <div className="owner-court-list">
          {visibleCourts.map((court) => (
            <article className="owner-court" key={court._id}>
              <CourtVisual court={court} className="owner-court-visual" />
              <div className="owner-court-info">
                <span className="category-text">{court.sport}</span>
                <h2>{court.name}</h2>
                <p>
                  <MapPin size={15} /> {court.district}, {court.city} ·{" "}
                  {court.subCourts?.length || 1} sân
                </p>
                <strong>
                  {money(court.pricePerHour)} <small>/ giờ</small>
                </strong>
              </div>
              <div className="owner-court-actions">
                {tab === "active" ? (
                  <>
                    <Link
                      className="button button-secondary"
                      to={`/owner/courts/${court._id}/edit`}
                    >
                      Chỉnh sửa
                    </Link>
                    <button
                      className="text-link danger-text"
                      onClick={() => setRemove(court)}
                    >
                      Ẩn sân
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={busy}
                    onClick={() => restore(court._id)}
                  >
                    <RotateCcw size={15} /> Mở lại sân
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        !error && (
          <div className="empty-state">
            <span className="empty-icon">
              <Store size={25} />
            </span>
            <h2>{tab === "archived" ? "Không có sân nào đang ẩn" : "Bạn chưa có sân nào"}</h2>
            <p>
              {tab === "archived"
                ? "Các sân bạn ẩn đi sẽ hiển thị tại đây để mở lại khi cần."
                : "Thêm sân đầu tiên để khách có thể tìm và đặt lịch."}
            </p>
            {tab === "active" && (
              <Link className="button button-primary" to="/owner/courts/new">
                <Plus size={17} /> Thêm sân
              </Link>
            )}
          </div>
        )
      )}
      <ConfirmDialog
        open={Boolean(remove)}
        title="Ẩn sân này?"
        confirmLabel="Ẩn sân"
        busy={busy}
        onCancel={() => setRemove(null)}
        onConfirm={archive}
      >
        Sân sẽ không còn xuất hiện trong danh sách tìm kiếm. Lịch đã đặt vẫn
        được lưu trong lịch sử.
      </ConfirmDialog>
    </div>
  );
}

async function prepareImageDataUrl(file) {
  const raw = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Không đọc được tệp ảnh."));
    reader.readAsDataURL(file);
  });
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("decode"));
      image.src = raw;
    });
    const maxWidth = 1280;
    const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.84);
  } catch {
    if (file.size > 1.8 * 1024 * 1024)
      throw new Error("Ảnh quá lớn (tối đa 1,8 MB).");
    return raw;
  }
}

export function CourtForm({ admin = false }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const backPath = admin ? "/admin/courts" : "/owner/courts";
  const [values, setValues] = useState(initial);
  const [directoryOnly, setDirectoryOnly] = useState(false);
  const [instantCheckout, setInstantCheckout] = useState(false);
  const [verifiedRates, setVerifiedRates] = useState(false);
  const [loading, setLoading] = useState(Boolean(id));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [newSubCourt, setNewSubCourt] = useState("");
  const [newAmenity, setNewAmenity] = useState("");
  useEffect(() => {
    if (!id) return;
    let active = true;
    api(`/courts/${id}`)
      .then((data) => {
        if (!active) return;
        const { court } = data;
        setDirectoryOnly(Boolean(court.directoryOnly));
        setInstantCheckout(court.directoryOnly === true && court.bookingEnabled && !court.bookingRequiresConfirmation);
        setValues(Object.fromEntries(Object.keys(initial).map((key) => [key, court[key] ?? initial[key]])));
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
  }, [id]);
  const set = (key) => (event) =>
    setValues((current) => ({ ...current, [key]: event.target.value }));
  function addSubCourt() {
    const trimmed = newSubCourt.trim();
    if (!trimmed) return;
    setValues((current) =>
      current.subCourts.includes(trimmed)
        ? current
        : { ...current, subCourts: [...current.subCourts, trimmed] },
    );
    setNewSubCourt("");
  }
  function removeSubCourt(name) {
    setValues((current) =>
      current.subCourts.length <= 1
        ? current
        : {
            ...current,
            subCourts: current.subCourts.filter((item) => item !== name),
          },
    );
  }
  function addPriceRule() {
    setValues((current) => ({
      ...current,
      priceRules: [
        ...current.priceRules,
        {
          label: "Giờ cao điểm",
          dayType: "weekday",
          startMinute: 1020,
          endMinute: Number(current.closeMinute) > 1020 ? Number(current.closeMinute) : 1320,
          pricePerHour: Number(current.pricePerHour) || 120000,
        },
      ],
    }));
  }
  function updatePriceRule(index, key, value) {
    setValues((current) => ({
      ...current,
      priceRules: current.priceRules.map((rule, idx) =>
        idx === index ? { ...rule, [key]: value } : rule,
      ),
    }));
  }
  function removePriceRule(index) {
    setValues((current) => ({
      ...current,
      priceRules: current.priceRules.filter((_, idx) => idx !== index),
    }));
  }
  function toggleAmenity(label) {
    setValues((current) => ({
      ...current,
      amenities: current.amenities.includes(label)
        ? current.amenities.filter((item) => item !== label)
        : [...current.amenities, label],
    }));
  }
  function addCustomAmenity() {
    const trimmed = newAmenity.trim();
    if (!trimmed) return;
    setValues((current) =>
      current.amenities.includes(trimmed)
        ? current
        : { ...current, amenities: [...current.amenities, trimmed] },
    );
    setNewAmenity("");
  }
  async function handleImageFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      const dataUrl = await prepareImageDataUrl(file);
      const uploaded = await api("/courts/upload", { method: "POST", body: { dataUrl } });
      setValues((current) => ({ ...current, imageUrl: uploaded.imageUrl }));
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(id ? `/courts/${id}` : "/courts", {
        method: id ? "PUT" : "POST",
        body: {
          ...values,
          ...(directoryOnly && { verifiedForCheckout: instantCheckout, confirmedVenueRates: verifiedRates }),
          pricePerHour: Number(values.pricePerHour),
          openMinute: Number(values.openMinute),
          closeMinute: Number(values.closeMinute),
          subCourts: values.subCourts.length ? values.subCourts : ["Sân 1"],
          priceRules: values.priceRules.map((rule) => ({
            ...rule,
            startMinute: Number(rule.startMinute),
            endMinute: Number(rule.endMinute),
            pricePerHour: Number(rule.pricePerHour),
          })),
        },
      });
      navigate(backPath);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  if (loading)
    return (
      <div className="container page-space">
        <div className="skeleton skeleton-detail" />
      </div>
    );
  return (
    <div className="container page-space narrow-page page-enter">
      <Link className="back-link" to={backPath}>
        <ArrowLeft size={16} /> {admin ? "Danh sách sân" : "Quản lý sân"}
      </Link>
      <div className="page-heading">
        <h1>{id ? "Chỉnh sửa sân" : "Thêm sân mới"}</h1>
        <p>Thông tin rõ ràng giúp người chơi dễ tìm được sân của bạn.</p>
      </div>
      <form className="panel form-stack" onSubmit={submit}>
        {error && <ErrorNotice message={error} />}
        <div className="form-grid">
          <label className="field">
            <span>Tên sân</span>
            <input
              required
              minLength={2}
              maxLength={100}
              value={values.name}
              onChange={set("name")}
              placeholder="Ví dụ: Sân cầu lông An Phú"
            />
          </label>
          <label className="field">
            <span>Môn thể thao</span>
            <select value={values.sport} onChange={set("sport")}>
              {sports.map((sport) => (
                <option key={sport}>{sport}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Tỉnh / thành phố</span>
            <input
              required
              maxLength={80}
              value={values.city}
              onChange={set("city")}
              placeholder="Ví dụ: Hà Nội"
            />
          </label>
          <label className="field">
            <span>Quận / huyện</span>
            <input
              required
              maxLength={80}
              value={values.district}
              onChange={set("district")}
              placeholder="Ví dụ: Cầu Giấy"
            />
          </label>
        </div>
        <label className="field">
          <span>Địa chỉ</span>
          <input
            required
            maxLength={200}
            value={values.address}
            onChange={set("address")}
            placeholder="Số nhà, tên đường"
          />
        </label>
        <label className="field">
          <span>
            Mô tả sân <small>(không bắt buộc)</small>
          </span>
          <textarea
            rows={4}
            maxLength={2000}
            value={values.description}
            onChange={set("description")}
            placeholder="Giới thiệu ngắn về sân và tiện ích..."
          />
        </label>
        <label className="field">
          <span>
            Số điện thoại sân <small>(không bắt buộc)</small>
          </span>
          <input
            maxLength={30}
            value={values.contactPhone}
            onChange={set("contactPhone")}
            placeholder="Ví dụ: 0912 345 678"
          />
        </label>
        <div className="field">
          <span>
            Ảnh sân <small>(không bắt buộc)</small>
          </span>
          <div className="upload-box">
            <div className="upload-controls">
              <label className="button button-secondary">
                {uploading ? "Đang tải ảnh..." : "Tải ảnh từ máy"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={uploading || busy}
                  onChange={handleImageFile}
                  hidden
                />
              </label>
              {values.imageUrl && (
                <button
                  type="button"
                  className="text-link danger-text"
                  onClick={() => setValues((current) => ({ ...current, imageUrl: "" }))}
                >
                  Xóa ảnh
                </button>
              )}
            </div>
            {values.imageUrl && (
              <img className="upload-preview" src={values.imageUrl} alt="Xem trước ảnh sân" />
            )}
            {!directoryOnly && <input
              inputMode="url"
              maxLength={500}
              value={values.imageUrl}
              onChange={set("imageUrl")}
              placeholder="Hoặc dán đường dẫn ảnh https://..."
            />}
          </div>
        </div>
        <div className="form-grid three">
          <label className="field">
            <span>Giá / giờ (đ)</span>
            <input
              required
              type="number"
              min="0"
              max="100000000"
              step="1000"
              value={values.pricePerHour}
              onChange={set("pricePerHour")}
              placeholder="120000"
            />
          </label>
          <label className="field">
            <span>Giờ mở cửa</span>
            <select value={values.openMinute} onChange={set("openMinute")}>
              {options.slice(0, -1).map((minute) => (
                <option key={minute} value={minute}>
                  {time(minute)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Giờ đóng cửa</span>
            <select value={values.closeMinute} onChange={set("closeMinute")}>
              {options.slice(1).map((minute) => (
                <option key={minute} value={minute}>
                  {time(minute)}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="field">
          <span>
            Danh sách sân con <small>({values.subCourts.length} sân)</small>
          </span>
          <div className="subcourt-pills">
            {values.subCourts.map((name) => (
              <span className="subcourt-pill static" key={name}>
                {name}
                {values.subCourts.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Xóa ${name}`}
                    onClick={() => removeSubCourt(name)}
                  >
                    ×
                  </button>
                )}
              </span>
            ))}
          </div>
          <div className="inline-add-row">
            <input
              maxLength={40}
              value={newSubCourt}
              onChange={(event) => setNewSubCourt(event.target.value)}
              placeholder="Ví dụ: Sân 2, Sân VIP..."
            />
            <button
              type="button"
              className="button button-secondary"
              onClick={addSubCourt}
            >
              Thêm sân con
            </button>
          </div>
        </div>

        <div className="field">
          <div className="field-header-inline">
            <span>
              Bảng giá theo khung giờ <small>(không bắt buộc)</small>
            </span>
            <button
              type="button"
              className="text-link"
              onClick={addPriceRule}
            >
              + Thêm khung giá
            </button>
          </div>
          {values.priceRules.length > 0 && (
            <div className="price-rules-editor">
              {values.priceRules.map((rule, index) => (
                <div className="price-rule-row" key={index}>
                  <input
                    maxLength={60}
                    value={rule.label}
                    onChange={(event) =>
                      updatePriceRule(index, "label", event.target.value)
                    }
                    placeholder="Tên khung giờ"
                  />
                  <select
                    value={rule.dayType}
                    onChange={(event) =>
                      updatePriceRule(index, "dayType", event.target.value)
                    }
                  >
                    <option value="all">Cả tuần</option>
                    <option value="weekday">Thứ 2 – Thứ 6</option>
                    <option value="weekend">Cuối tuần</option>
                  </select>
                  <select
                    value={rule.startMinute}
                    onChange={(event) =>
                      updatePriceRule(
                        index,
                        "startMinute",
                        Number(event.target.value),
                      )
                    }
                  >
                    {options.slice(0, -1).map((minute) => (
                      <option key={minute} value={minute}>
                        {time(minute)}
                      </option>
                    ))}
                  </select>
                  <select
                    value={rule.endMinute}
                    onChange={(event) =>
                      updatePriceRule(
                        index,
                        "endMinute",
                        Number(event.target.value),
                      )
                    }
                  >
                    {options.slice(1).map((minute) => (
                      <option key={minute} value={minute}>
                        {time(minute)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="0"
                    max="100000000"
                    step="1000"
                    value={rule.pricePerHour}
                    onChange={(event) =>
                      updatePriceRule(
                        index,
                        "pricePerHour",
                        event.target.value,
                      )
                    }
                    placeholder="Giá / giờ"
                  />
                  <button
                    type="button"
                    className="text-link danger-text"
                    onClick={() => removePriceRule(index)}
                  >
                    Xóa
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {directoryOnly && <fieldset className="field court-checkout-settings">
          <legend>Thanh toán VietQR</legend>
          <label><input type="checkbox" checked={instantCheckout} onChange={(event) => {
            setInstantCheckout(event.target.checked);
            setVerifiedRates(false);
          }} /> Cho khách thanh toán ngay khi chọn giờ</label>
          <small>Nếu tắt, từng yêu cầu cần được duyệt trước khi khách nhận mã VietQR.</small>
          {instantCheckout && <label><input type="checkbox" required checked={verifiedRates} onChange={(event) => setVerifiedRates(event.target.checked)} /> Tôi đã xác nhận giờ, số sân con và giá với cơ sở.</label>}
        </fieldset>}

        <div className="field">
          <span>
            Tiện ích sân <small>(không bắt buộc)</small>
          </span>
          <div className="subcourt-pills">
            {PRESET_AMENITIES.map((label) => (
              <button
                key={label}
                type="button"
                className={`subcourt-pill ${values.amenities.includes(label) ? "active" : ""}`}
                onClick={() => toggleAmenity(label)}
              >
                {label}
              </button>
            ))}
            {values.amenities
              .filter((label) => !PRESET_AMENITIES.includes(label))
              .map((label) => (
                <button
                  key={label}
                  type="button"
                  className="subcourt-pill active"
                  onClick={() => toggleAmenity(label)}
                >
                  {label} ×
                </button>
              ))}
          </div>
          <div className="inline-add-row">
            <input
              maxLength={40}
              value={newAmenity}
              onChange={(event) => setNewAmenity(event.target.value)}
              placeholder="Thêm tiện ích khác..."
            />
            <button
              type="button"
              className="button button-secondary"
              onClick={addCustomAmenity}
            >
              Thêm tiện ích
            </button>
          </div>
        </div>

        <div className="form-actions">
          <Link className="button button-secondary" to={backPath}>
            Hủy
          </Link>
          <button className="button button-primary" disabled={busy}>
            {busy ? "Đang lưu..." : id ? "Lưu thay đổi" : "Tạo sân"}
          </button>
        </div>
      </form>
    </div>
  );
}

const PAYMENT_BADGES = {
  unpaid: { text: "Chưa thanh toán", cls: "unpaid" },
  pending_review: { text: "Chờ xác nhận", cls: "pending" },
  paid: { text: "Đã thanh toán", cls: "paid" },
};

export function OwnerStats() {
  const [courts, setCourts] = useState([]);
  const [filterCourtId, setFilterCourtId] = useState("");
  const [range, setRange] = useState("all");
  const statsQuery = new URLSearchParams({ range });
  if (filterCourtId) statsQuery.set("courtId", filterCourtId);
  const { data, error } = useLiveRevenue(`/owner/stats?${statsQuery}`);

  useEffect(() => {
    let active = true;
    api("/owner/courts")
      .then((res) => {
        if (active) setCourts([...(res.courts || []), ...(res.archivedCourts || [])]);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const bookings = data?.recent || [];
  return (
    <div className="container page-space page-enter">
      <Link className="back-link" to="/owner/courts">
        <ArrowLeft size={16} /> Quản lý sân
      </Link>
      <div className="owner-header">
        <div className="page-heading">
          <h1>Thống kê sân</h1>
          <p>Thông tin được tổng hợp từ các lịch đặt đã xác nhận.</p>
        </div>
        <div className="owner-header-actions">
          <Link className="button button-secondary" to="/owner/revenue">
            <TrendingUp size={17} /> Xem biểu đồ doanh thu
          </Link>
        </div>
      </div>
      <ManagementWelcome />
      {error ? (
        <ErrorNotice message={error} />
      ) : !data ? (
        <div className="skeleton skeleton-detail" />
      ) : (
        <>
          <div className="stats-grid">
            <div className="stat-card">
              <span className="stat-icon">
                <Store size={20} />
              </span>
              <p>Sân đang hoạt động</p>
              <strong>{data.courtCount}</strong>
            </div>
            <div className="stat-card">
              <span className="stat-icon">
                <CalendarDays size={20} />
              </span>
              <p>Khung giờ đã đặt</p>
              <strong>{data.totalBookings}</strong>
            </div>
            <Link className="stat-card management-stat-link" to="/owner/revenue">
              <span className="stat-icon kpi-indigo">
                <Wallet size={20} />
              </span>
              <p>Doanh thu dự kiến</p>
              <strong>{money(data.estimatedRevenue)}</strong>
            </Link>
          </div>
          <div className="panel stats-list">
            <div className="section-heading compact">
              <div>
                <h2>Lịch đặt gần đây</h2>
                <p>Tổng hợp các khung giờ khách đã đặt theo bộ lọc hiện tại.</p>
              </div>
            </div>
            {bookings.length ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Sân</th>
                      <th>Người đặt</th>
                      <th>Ngày</th>
                      <th>Giờ</th>
                      <th>Giá</th>
                      <th>Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bookings.map((booking) => (
                      <tr key={booking._id}>
                        <td>
                          {booking.court?.name || "—"}
                          {booking.subCourt && (
                            <small className="subcourt-inline">
                              {" "}
                              ({booking.subCourt})
                            </small>
                          )}
                        </td>
                        <td>{booking.user?.name || "—"}</td>
                        <td>{formatDate(booking.date)}</td>
                        <td>{time(booking.startMinute)}</td>
                        <td>{money(booking.price)}</td>
                        <td>
                          <span
                            className={`status ${booking.status === "confirmed" ? "confirmed" : "cancelled"}`}
                          >
                            {booking.status === "confirmed"
                              ? "Đã đặt"
                              : "Đã hủy"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted">Chưa có lịch đặt nào.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function OwnerRevenue() {
  const [courts, setCourts] = useState([]);
  const [filterCourtId, setFilterCourtId] = useState("");
  const [range, setRange] = useState("all");
  const statsQuery = new URLSearchParams({ range });
  if (filterCourtId) statsQuery.set("courtId", filterCourtId);
  const { data, error } = useLiveRevenue(`/owner/stats?${statsQuery}`);

  useEffect(() => {
    let active = true;
    api("/owner/courts")
      .then((res) => {
        if (active) setCourts([...(res.courts || []), ...(res.archivedCourts || [])]);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  return (
    <RevenueDashboard
      courts={courts}
      courtId={filterCourtId}
      onCourtChange={setFilterCourtId}
      range={range}
      onRangeChange={setRange}
      data={data}
      error={error}
    />
  );
}

export function OwnerSchedule({ admin = false }) {
  const base = admin ? "/admin" : "/owner";
  const [courts, setCourts] = useState([]);
  const [courtId, setCourtId] = useState("");
  const [now, setNow] = useState(() => new Date());
  const currentToday = today(now);
  const tomorrowDate = useMemo(
    () => nextDays(2, currentToday)[1]?.date || "",
    [currentToday],
  );
  const [date, setDate] = useState(() => today());
  const [lockSelected, setLockSelected] = useState([]);
  const [lockNote, setLockNote] = useState("");
  const [activeCell, setActiveCell] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const schedulePath = courtId ? `${base}/schedule?courtId=${encodeURIComponent(courtId)}&date=${encodeURIComponent(date)}` : null;
  const { data: schedule, error: scheduleError } = useLiveData(schedulePath, refresh);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (date < currentToday) setDate(currentToday);
  }, [date, currentToday]);

  useEffect(() => {
    setLockSelected((current) =>
      current.filter((item) => isFutureSlot(date, item.startMinute, now)),
    );
  }, [date, now]);

  const visibleTimes = useMemo(
    () =>
      (schedule?.times || []).filter((startMinute) =>
        isFutureSlot(date, startMinute, now),
      ),
    [schedule?.times, date, now],
  );
  const visibleTimeSet = useMemo(() => new Set(visibleTimes), [visibleTimes]);
  const visibleMatrix = useMemo(
    () =>
      (schedule?.matrix || []).map((row) => ({
        ...row,
        slots: row.slots.filter((slot) => visibleTimeSet.has(slot.startMinute)),
      })),
    [schedule?.matrix, visibleTimeSet],
  );

  useEffect(() => {
    let active = true;
    api(admin ? "/admin/courts?all=1" : "/owner/courts")
      .then((res) => {
        if (!active) return;
        const list = res.courts || [];
        setCourts(list);
        if (list.length && !courtId) setCourtId(list[0]._id);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => { active = false; };
  }, [admin]);

  useEffect(() => {
    setLockSelected([]);
    setActiveCell(null);
  }, [base, courtId, date]);

  useEffect(() => {
    if (!schedule) return;
    setActiveCell((current) => {
      if (!current) return null;
      const slot = schedule.matrix.find((row) => row.subCourt === current.subCourt)
        ?.slots.find((item) => item.startMinute === current.startMinute);
      return slot && slot.status !== "free" ? { ...slot, subCourt: current.subCourt } : null;
    });
  }, [schedule]);

  function toggleLockCell(subCourt, startMinute) {
    setLockSelected((current) => {
      const exists = current.some(
        (item) => item.subCourt === subCourt && item.startMinute === startMinute,
      );
      if (exists) {
        return current.filter(
          (item) => !(item.subCourt === subCourt && item.startMinute === startMinute),
        );
      }
      return [...current, { subCourt, startMinute }];
    });
  }

  async function lockSlots() {
    if (!lockSelected.length || !courtId) return;
    setBusy(true);
    setError("");
    try {
      await api(`${base}/locks`, {
        method: "POST",
        body: { courtId, date, items: lockSelected, note: lockNote.trim() },
      });
      setLockSelected([]);
      setLockNote("");
      setRefresh((v) => v + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function unlockSlot(lockId) {
    setBusy(true);
    setError("");
    try {
      await api(`${base}/locks/${lockId}`, { method: "DELETE" });
      setActiveCell(null);
      setRefresh((v) => v + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function approveCell(bookingId) {
    setBusy(true);
    setError("");
    try {
      await api(`${base}/bookings/${bookingId}/approve`, {
        method: "PATCH",
        body: { applyToGroup: true },
      });
      setActiveCell(null);
      setRefresh((v) => v + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function cancelBookingCell() {
    if (!cancelTarget) return;
    setBusy(true);
    setError("");
    try {
      await api(`${base}/bookings/${cancelTarget.bookingId}/cancel`, {
        method: "PATCH",
        body: { applyToGroup: true },
      });
      setCancelTarget(null);
      setActiveCell(null);
      setRefresh((v) => v + 1);
    } catch (err) {
      setCancelTarget(null);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container page-space page-enter">
      <div className="owner-header">
        <div className="page-heading">
          <h1>Lịch &amp; khóa giờ</h1>
          <p>Theo dõi lịch đặt theo ngày, khóa giờ bảo trì hoặc đặt tại quầy.</p>
        </div>
        <div className="schedule-toolbar">
          <select
            aria-label="Chọn sân"
            value={courtId}
            onChange={(event) => setCourtId(event.target.value)}
          >
            {courts.map((court) => (
              <option key={court._id} value={court._id}>
                {court.name}
              </option>
            ))}
          </select>
          <input
            type="date"
            aria-label="Ngày xem lịch"
            min={currentToday}
            value={date}
            onChange={(event) => {
              const nextDate = event.target.value || currentToday;
              setDate(nextDate < currentToday ? currentToday : nextDate);
            }}
          />
        </div>
      </div>

      {(error || scheduleError) && <ErrorNotice message={error || scheduleError} />}

      {!schedule ? (
        <div className="skeleton skeleton-detail" />
      ) : (
        <div className="panel tab-panel">
          <div className="slot-legend">
            <span><i /> Trống (bấm để chọn khóa)</span>
            <span><i className="selected" /> Đang chọn khóa</span>
            <span><i className="locked" /> Đã khóa (bấm để mở)</span>
            <span><i className="tournament-reserved" /> Đã dành cho giải đấu</span>
            <span><i className="booked" /> Khách đã đặt (bấm để xử lý)</span>
            <span className="slot-live-clock">
              <Clock3 size={13} /> Hiện tại: {currentTimeLabel(now)}
            </span>
          </div>

          {visibleTimes.length === 0 ? (
            <div className="matrix-empty">
              <p>Hôm nay đã hết khung giờ còn lại để khóa hoặc xử lý.</p>
              {tomorrowDate && (
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setDate(tomorrowDate)}
                >
                  Xem lịch ngày mai
                </button>
              )}
            </div>
          ) : (
            <div className="matrix-scroll" role="region" aria-label="Lịch các sân con theo giờ" tabIndex={0}>
              <table className="matrix-table">
                <thead>
                  <tr>
                    <th className="matrix-sticky">Sân / giờ</th>
                    {visibleTimes.map((startMinute) => (
                      <th key={startMinute}>{time(startMinute)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibleMatrix.map((row) => (
                    <tr key={row.subCourt}>
                      <th className="matrix-sticky" scope="row">{row.subCourt}</th>
                      {row.slots.map((slot) => {
                        const isPickingLock = lockSelected.some(
                          (item) => item.subCourt === row.subCourt && item.startMinute === slot.startMinute,
                        );
                        const cls =
                          slot.status === "tournament" ? "tournament-reserved" : slot.status === "locked"
                            ? "locked"
                            : slot.status === "booked"
                              ? "booked"
                              : isPickingLock
                                ? "selected"
                                : "";
                        return (
                          <td key={`${row.subCourt}-${slot.startMinute}`}>
                            <button
                              type="button"
                              className={`slot matrix-cell owner-cell ${cls}`}
                              aria-pressed={slot.status === "free" ? isPickingLock : undefined}
                              onClick={() => {
                                if (slot.status === "free") {
                                  setActiveCell(null);
                                  toggleLockCell(row.subCourt, slot.startMinute);
                                } else {
                                  setActiveCell({ ...slot, subCourt: row.subCourt });
                                }
                              }}
                            >
                              {slot.status === "tournament" ? "Giải đấu" : slot.status === "locked"
                                ? "Khóa"
                                : slot.status === "booked"
                                  ? slot.bookingCode || "Đặt"
                                  : "Trống"}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {lockSelected.length > 0 && (
            <div className="owner-lock-bar">
              <Lock size={17} />
              <span>Đã chọn <strong>{lockSelected.length}</strong> khung giờ để khóa</span>
              <input
                maxLength={200}
                value={lockNote}
                onChange={(event) => setLockNote(event.target.value)}
                placeholder="Lý do khóa (vd: bảo trì, khách vãng lai)"
              />
              <button
                type="button"
                className="button button-primary"
                disabled={busy}
                onClick={lockSlots}
              >
                {busy ? "Đang khóa..." : "Khóa khung giờ"}
              </button>
            </div>
          )}

          {activeCell && (
            <div className="owner-cell-inspector">
              <div>
                <strong>
                  {activeCell.subCourt} · {time(activeCell.startMinute)}–{time(activeCell.startMinute + 30)}
                </strong>
                {activeCell.status === "tournament" ? (
                  <p>Đã dành cho giải đấu</p>
                ) : activeCell.status === "locked" ? (
                  <p>Trạng thái: Đã khóa ({activeCell.note || "Khóa tại quầy"})</p>
                ) : (
                  <p>
                    Khách: <strong>{activeCell.customerName || "—"}</strong>
                    {activeCell.customerPhone ? ` · ${activeCell.customerPhone}` : ""}
                    {activeCell.bookingCode ? ` · Mã ${activeCell.bookingCode}` : ""}
                    {activeCell.bookingStatus === "pending_payment" ? " · Giữ chỗ 30p" : ""}
                    {" · "}
                    <span className={`pay-badge ${(PAYMENT_BADGES[activeCell.paymentStatus] || PAYMENT_BADGES.unpaid).cls}`}>
                      {(PAYMENT_BADGES[activeCell.paymentStatus] || PAYMENT_BADGES.unpaid).text}
                    </span>
                    {activeCell.cancellationRequestedAt && <span className="status pending">Chờ xác nhận hủy</span>}
                  </p>
                )}
                {activeCell.status === "booked" && <BookingTimeline booking={activeCell} />}
              </div>
              <div className="owner-cell-actions">
                {activeCell.status === "tournament" ? (
                  <Link className="button button-secondary" to={`/${admin ? "admin" : "owner"}/tournaments/${activeCell.tournamentId}`}>Xem giải đấu</Link>
                ) : activeCell.status === "locked" ? (
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={busy}
                    onClick={() => unlockSlot(activeCell.bookingId)}
                  >
                    <Unlock size={15} /> Mở khóa giờ
                  </button>
                ) : (
                  <>
                    {activeCell.paymentStatus !== "paid" && (
                      <button
                        type="button"
                        className="button button-primary"
                        disabled={busy}
                        onClick={() => approveCell(activeCell.bookingId)}
                      >
                        Xác nhận đã TT
                      </button>
                    )}
                    {activeCell.cancellationRequestedAt && (
                      <button
                        type="button"
                        className="button button-secondary danger-text"
                        disabled={busy}
                        onClick={() => setCancelTarget(activeCell)}
                      >
                        Xác nhận hủy
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Xác nhận yêu cầu hủy?"
        confirmLabel="Xác nhận hủy"
        danger
        busy={busy}
        onCancel={() => setCancelTarget(null)}
        onConfirm={cancelBookingCell}
      >
        Chỉ những khung giờ khách đã yêu cầu hủy trong đơn {cancelTarget?.bookingCode || "này"} được hủy và mở lại. Việc hủy không tự động hoàn tiền.
      </ConfirmDialog>
    </div>
  );
}

export function OwnerBookings() {
  const [params] = useSearchParams();
  const bookingId = params.get("booking") || "";
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const query = new URLSearchParams({ page: String(page) });
  if (bookingId) query.set("booking", bookingId);
  const { data: bookings, error: loadError } = useLiveData(`/owner/bookings?${query}`, refresh);
  useEffect(() => { setPage(1); }, [bookingId]);

  useEffect(() => {
    if (bookings && page > Math.max(1, bookings.pages)) setPage(Math.max(1, bookings.pages));
  }, [bookings, page]);

  async function approve(bookingId, venueDecision) {
    setBusy(true);
    setError("");
    try {
      await api(`/owner/bookings/${bookingId}/approve`, {
        method: "PATCH",
        body: venueDecision ? { venueDecision, venueChecked: venueDecision === "accept" } : { applyToGroup: true },
      });
      setRefresh((v) => v + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmCancel() {
    if (!cancelTarget) return;
    setBusy(true);
    setError("");
    try {
      await api(`/owner/bookings/${cancelTarget._id}/cancel`, {
        method: "PATCH",
        body: { applyToGroup: true },
      });
      setCancelTarget(null);
      setRefresh((v) => v + 1);
    } catch (err) {
      setCancelTarget(null);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container page-space page-enter">
      <div className="page-heading"><p className="section-kicker">KHÔNG GIAN CHỦ SÂN</p><h1>Lịch đặt sân</h1><p>Theo dõi lịch đặt và xác nhận yêu cầu hủy từ khách.</p></div>
      {bookingId && <p className="management-notification-filter">Đang xem lịch từ thông báo. <Link to="/owner/bookings">Xem tất cả lịch đặt</Link></p>}
      {(error || loadError) ? <ErrorNotice message={error || loadError} /> : !bookings ? <div className="skeleton skeleton-detail" /> : (
        <div className="panel management-table-panel">
          <div className="management-table-heading"><h2>Lịch đặt gần đây</h2><span>{bookings.total} đơn</span></div>
          {bookingId && !bookings.bookings.length
            ? <p className="muted">Lịch trong thông báo không còn tồn tại hoặc đã hết hạn.</p>
            : <ManagementBookingsTable bookings={bookings.bookings} busy={busy} onApprove={approve} onCancel={setCancelTarget} />}
          {bookings.pages > 1 && <div className="pagination">
            <button className="button button-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trước</button>
            <span>Trang {page} / {bookings.pages}</span>
            <button className="button button-secondary" disabled={page >= bookings.pages} onClick={() => setPage(page + 1)}>Sau</button>
          </div>}
        </div>
      )}
      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Xác nhận yêu cầu hủy?"
        confirmLabel="Xác nhận hủy"
        danger
        busy={busy}
        onCancel={() => setCancelTarget(null)}
        onConfirm={confirmCancel}
      >
        Chỉ những khung giờ khách đã yêu cầu hủy trong đơn {cancelTarget?.bookingCode || "này"} được hủy và mở lại. Việc hủy không tự động hoàn tiền.
      </ConfirmDialog>
    </div>
  );
}
