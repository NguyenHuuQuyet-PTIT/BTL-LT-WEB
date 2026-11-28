import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  BarChart3,
  CalendarDays,
  MapPin,
  Plus,
  Store,
  Wallet,
} from "lucide-react";
import { api } from "../lib/api";
import { formatDate, money, time } from "../lib/format";
import { ConfirmDialog, CourtVisual, ErrorNotice } from "../components/Common";
import ManagementWelcome from "../components/ManagementWelcome";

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
        if (active) setCourts(data.courts);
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
  return (
    <div className="container page-space page-enter">
      <div className="owner-header">
        <div className="page-heading">
          <p className="section-kicker">KHÔNG GIAN CHỦ SÂN</p>
          <h1>Quản lý sân</h1>
          <p>Theo dõi và cập nhật các sân của bạn.</p>
        </div>
        <div className="owner-header-actions">
          <Link className="button button-secondary" to="/owner/stats">
            <BarChart3 size={17} /> Thống kê
          </Link>
          <Link className="button button-primary" to="/owner/courts/new">
            <Plus size={17} /> Thêm sân
          </Link>
        </div>
      </div>
      {error && (
        <ErrorNotice
          message={error}
          onRetry={() => setRefresh((value) => value + 1)}
        />
      )}
      {loading ? (
        <div className="skeleton skeleton-detail" />
      ) : courts.length ? (
        <div className="owner-court-list">
          {courts.map((court) => (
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
            <h2>Bạn chưa có sân nào</h2>
            <p>Thêm sân đầu tiên để khách có thể tìm và đặt lịch.</p>
            <Link className="button button-primary" to="/owner/courts/new">
              <Plus size={17} /> Thêm sân
            </Link>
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
        if (active)
          setValues(
            Object.fromEntries(
              Object.keys(initial).map((key) => [
                key,
                data.court[key] ?? initial[key],
              ]),
            ),
          );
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
            <input
              inputMode="url"
              maxLength={500}
              value={values.imageUrl}
              onChange={set("imageUrl")}
              placeholder="Hoặc dán đường dẫn ảnh https://..."
            />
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

export function OwnerStats() {
  const [data, setData] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    Promise.all([api("/owner/stats"), api("/owner/bookings")])
      .then(([stats, list]) => {
        if (active) {
          setData(stats);
          setBookings(list.bookings);
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <div className="container page-space page-enter">
      <Link className="back-link" to="/owner/courts">
        <ArrowLeft size={16} /> Quản lý sân
      </Link>
      <div className="page-heading">
        <p className="section-kicker">TỔNG QUAN</p>
        <h1>Thống kê sân</h1>
        <p>Thông tin được tổng hợp từ các lịch đặt đã xác nhận.</p>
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
            <div className="stat-card">
              <span className="stat-icon">
                <Wallet size={20} />
              </span>
              <p>Doanh thu dự kiến</p>
              <strong>{money(data.estimatedRevenue)}</strong>
            </div>
          </div>
          <div className="panel stats-list">
            <div className="section-heading compact">
              <div>
                <h2>Lịch đặt gần đây</h2>
                <p>Doanh thu dự kiến chưa phản ánh trạng thái thanh toán.</p>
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

export function OwnerBookings() {
  const [bookings, setBookings] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    api("/owner/bookings")
      .then((data) => { if (active) setBookings(data.bookings); })
      .catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, []);
  return (
    <div className="container page-space page-enter">
      <div className="page-heading"><p className="section-kicker">KHÔNG GIAN CHỦ SÂN</p><h1>Lịch đặt sân</h1><p>Các lịch đặt gần đây tại sân của bạn.</p></div>
      {error ? <ErrorNotice message={error} /> : !bookings ? <div className="skeleton skeleton-detail" /> : (
        <div className="panel management-table-panel">
          {bookings.length ? <div className="table-scroll"><table><thead><tr><th>Sân</th><th>Người đặt</th><th>Ngày</th><th>Giờ</th><th>Giá</th><th>Trạng thái</th></tr></thead><tbody>
            {bookings.map((booking) => <tr key={booking._id}><td>{booking.court?.name || "—"}{booking.subCourt && <small className="subcourt-inline"> ({booking.subCourt})</small>}</td><td>{booking.user?.name || "—"}</td><td>{formatDate(booking.date)}</td><td>{time(booking.startMinute)}</td><td>{money(booking.price)}</td><td><span className={`status ${booking.status === "confirmed" ? "confirmed" : "cancelled"}`}>{booking.status === "confirmed" ? "Đã đặt" : "Đã hủy"}</span></td></tr>)}
          </tbody></table></div> : <p className="muted">Chưa có lịch đặt nào.</p>}
        </div>
      )}
    </div>
  );
}
