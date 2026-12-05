import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, CalendarDays, Eye, EyeOff, Plus, Store, TrendingUp, Users } from "lucide-react";
import { api } from "../lib/api";
import { useLiveData, useLiveRevenue } from "../lib/useLiveRevenue";
import { formatDate, isFutureSlot, money, time } from "../lib/format";
import { ConfirmDialog, ErrorNotice } from "../components/Common";
import ManagementWelcome from "../components/ManagementWelcome";
import { RevenueDashboard } from "../components/RevenueDashboard";
import { ManagementBookingsTable } from "../components/ManagementBookingsTable";
import { AdminBookingEditDialog } from "../components/AdminBookingEditDialog";
import { DeleteOwnerDialog } from "../components/DeleteOwnerDialog";
import { AssignCourtDialog } from "../components/AssignCourtDialog";
import { useAuth } from "../AuthContext";

function useAdminData(path, page = 1, refresh = 0) {
  const [state, setState] = useState({ data: null, error: "" });
  useEffect(() => {
    let active = true;
    setState({ data: null, error: "" });
    api(`${path}${path.includes("?") ? "&" : "?"}page=${page}`)
      .then((data) => { if (active) setState({ data, error: "" }); })
      .catch((error) => { if (active) setState({ data: null, error: error.message }); });
    return () => { active = false; };
  }, [path, page, refresh]);
  return state;
}

function PageHeading({ title, children }) {
  return <div className="page-heading"><p className="section-kicker">QUẢN TRỊ HỆ THỐNG</p><h1>{title}</h1><p>{children}</p></div>;
}

function LoadState({ data, error }) {
  if (error) return <ErrorNotice message={error} />;
  if (!data) return <div className="skeleton skeleton-detail" />;
  return null;
}

function Pagination({ data, page, setPage }) {
  if (!data || data.pages <= 1) return null;
  return <div className="management-pagination"><button className="button button-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trang trước</button><span>Trang {page} / {data.pages}</span><button className="button button-secondary" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Trang sau</button></div>;
}

export function AdminOverview() {
  const { data, error } = useLiveRevenue("/admin/overview");
  return <div className="container page-space page-enter">
    <PageHeading title="Tổng quan">Theo dõi hoạt động trên toàn hệ thống Mân Đàn.FC.</PageHeading>
    <ManagementWelcome admin />
    <LoadState data={data} error={error} />
    {data && <>
      <div className="stats-grid">
        <Link className="stat-card management-stat-link" to="/admin/users"><span className="stat-icon"><Users size={20} /></span><p>Tài khoản</p><strong>{data.users}</strong></Link>
        <Link className="stat-card management-stat-link" to="/admin/courts"><span className="stat-icon"><Store size={20} /></span><p>Sân đang hiển thị</p><strong>{data.courts}</strong></Link>
        <Link className="stat-card management-stat-link" to="/admin/bookings"><span className="stat-icon"><CalendarDays size={20} /></span><p>Lịch đặt</p><strong>{data.bookings}</strong></Link>
      </div>
      <Link className="panel revenue-shortcut-card" to="/admin/revenue">
        <div className="revenue-shortcut-left">
          <span className="stat-icon kpi-indigo"><TrendingUp size={20} /></span>
          <div>
            <strong>Báo cáo doanh thu &amp; biểu đồ</strong>
            <p>Dự kiến: <b>{money(data.estimatedRevenue)}</b> · Đã thanh toán: <b>{money(data.paidRevenue)}</b></p>
          </div>
        </div>
        <span className="button button-secondary">
          Mở mục doanh thu <ArrowRight size={15} />
        </span>
      </Link>
    </>}
  </div>;
}

export function AdminRevenue() {
  const [range, setRange] = useState("all");
  const [courtId, setCourtId] = useState("");
  const { data: courtsRes } = useAdminData("/admin/courts?all=1&includeArchived=1");
  const query = new URLSearchParams({ range });
  if (courtId) query.set("courtId", courtId);
  const { data, error } = useLiveRevenue(`/admin/overview?${query}`);
  const courts = courtsRes?.courts || [];

  return (
    <RevenueDashboard
      admin
      courts={courts}
      courtId={courtId}
      onCourtChange={setCourtId}
      range={range}
      onRangeChange={setRange}
      data={data}
      error={error}
    />
  );
}

export function AdminCourts() {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [assignment, setAssignment] = useState(null);
  const [managerId, setManagerId] = useState("");
  const [owners, setOwners] = useState([]);
  const [loadingOwners, setLoadingOwners] = useState(false);
  const [ownersError, setOwnersError] = useState("");
  const [assignBusy, setAssignBusy] = useState(false);
  const [assignError, setAssignError] = useState("");
  const [assignSuccess, setAssignSuccess] = useState("");
  const { data, error } = useAdminData("/admin/courts", page, refresh);
  useEffect(() => {
    if (!assignment) return undefined;
    let active = true;
    setLoadingOwners(true);
    setOwnersError("");
    api("/admin/owners")
      .then((result) => { if (active) setOwners(result.owners || []); })
      .catch((err) => { if (active) { setOwners([]); setOwnersError(err.message); } })
      .finally(() => { if (active) setLoadingOwners(false); });
    return () => { active = false; };
  }, [assignment]);
  function openAssignment(court) {
    setManagerId("");
    setAssignError("");
    setAssignSuccess("");
    setLoadingOwners(true);
    setAssignment(court);
  }
  async function assignCourt() {
    if (!assignment || !managerId) return;
    setAssignBusy(true);
    setAssignError("");
    try {
      const result = await api(`/admin/courts/${assignment._id}/manager`, { method: "PATCH", body: { managerId } });
      setAssignSuccess(`Đã giao ${assignment.name} cho ${result.court.owner.name}.`);
      setAssignment(null);
      setRefresh((value) => value + 1);
    } catch (err) {
      setAssignError(err.message);
    } finally { setAssignBusy(false); }
  }
  async function changeStatus() {
    setBusy(true);
    setActionError("");
    try {
      await api(`/admin/courts/${selected._id}/status`, { method: "PATCH", body: { active: !selected.active } });
      setSelected(null);
      setRefresh((value) => value + 1);
    } catch (err) {
      setSelected(null);
      setActionError(err.message);
    } finally { setBusy(false); }
  }
  return <div className="container page-space page-enter">
    <div className="owner-header">
      <PageHeading title="Danh sách sân">Xem, chỉnh sửa và thay đổi trạng thái hiển thị của các sân.</PageHeading>
      <Link className="button button-primary" to="/admin/courts/new"><Plus size={17} /> Thêm sân</Link>
    </div>
    {(error || actionError) && <ErrorNotice message={error || actionError} />}
    {assignSuccess && <div className="notice notice-success" role="status">{assignSuccess}</div>}
    {!data && !error && <div className="skeleton skeleton-detail" />}
    {data && <div className="panel management-table-panel">
      <div className="management-table-heading"><h2>Tất cả sân</h2><span>{data.total} sân</span></div>
      {data.courts.length ? <div className="table-scroll"><table><thead><tr><th>Tên sân</th><th>Chủ sân</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>
        {data.courts.map((court) => <tr key={court._id}><td><strong>{court.name}</strong><small className="management-cell-sub">{court.address || court.city}</small></td><td>{court.owner?.name || "Chưa có chủ sân"}</td><td><span className={`status ${court.active ? "confirmed" : "cancelled"}`}>{court.active ? "Đang hiển thị" : "Đã ẩn"}</span></td><td><span className="admin-table-actions">{court.active && <Link className="text-link" to={`/admin/courts/${court._id}/edit`}>Chỉnh sửa</Link>}<button type="button" className="text-link" onClick={() => openAssignment(court)}>Giao quản lý</button><button className="text-link" onClick={() => setSelected(court)}>{court.active ? "Ẩn sân" : "Hiện sân"}</button></span></td></tr>)}
      </tbody></table></div> : <p className="muted">Chưa có sân nào.</p>}
      <Pagination data={data} page={page} setPage={setPage} />
    </div>}
    <ConfirmDialog open={Boolean(selected)} title={selected?.active ? "Ẩn sân này?" : "Hiện sân này?"} confirmLabel={selected?.active ? "Ẩn sân" : "Hiện sân"} busy={busy} onCancel={() => setSelected(null)} onConfirm={changeStatus}>
      {selected?.active ? "Sân sẽ không còn xuất hiện trong tìm kiếm. Lịch đã đặt vẫn được giữ lại." : "Sân sẽ xuất hiện trở lại trong tìm kiếm."}
    </ConfirmDialog>
    <AssignCourtDialog court={assignment} admin={user} owners={owners} loadingOwners={loadingOwners} ownersError={ownersError}
      managerId={managerId} onManagerChange={setManagerId} busy={assignBusy} error={assignError}
      onCancel={() => setAssignment(null)} onConfirm={assignCourt} />
  </div>;
}

export function AdminUsers() {
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [values, setValues] = useState({ name: "", identity: "", password: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [success, setSuccess] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [transferTo, setTransferTo] = useState("");
  const [owners, setOwners] = useState([]);
  const [loadingOwners, setLoadingOwners] = useState(false);
  const [ownersError, setOwnersError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const { data, error } = useAdminData("/admin/users", page, refresh);
  const roles = { customer: "Người chơi", owner: "Chủ sân", admin: "Quản trị viên" };
  const set = (name) => (event) => setValues((current) => ({ ...current, [name]: event.target.value }));
  useEffect(() => {
    if (data && page > Math.max(1, data.pages)) setPage(Math.max(1, data.pages));
  }, [data, page]);
  useEffect(() => {
    if (!deleteTarget) return;
    let active = true;
    setLoadingOwners(true);
    setOwnersError("");
    api("/admin/owners")
      .then((result) => { if (active) setOwners(result.owners || []); })
      .catch((err) => { if (active) { setOwners([]); setOwnersError(err.message); } })
      .finally(() => { if (active) setLoadingOwners(false); });
    return () => { active = false; };
  }, [deleteTarget]);
  function askDelete(owner) {
    setSuccess("");
    setDeleteError("");
    setTransferTo("");
    setOwners([]);
    setOwnersError("");
    setLoadingOwners(true);
    setDeleteTarget(owner);
  }
  async function deleteOwner() {
    if (!deleteTarget) return;
    setBusy(true);
    setDeleteError("");
    try {
      const result = await api(`/admin/users/${deleteTarget._id}`, { method: "DELETE", body: { transferTo } });
      setSuccess(`Đã xóa tài khoản ${deleteTarget.name} và chuyển ${result.transferredCourts} sân. Lịch đặt vẫn được giữ lại.`);
      setDeleteTarget(null);
      setRefresh((value) => value + 1);
    } catch (err) {
      setDeleteError(err.message);
    } finally { setBusy(false); }
  }
  function closeForm() {
    setShowForm(false);
    setShowPassword(false);
    setFormError("");
    setValues({ name: "", identity: "", password: "", confirm: "" });
  }
  async function createOwner(event) {
    event.preventDefault();
    setFormError("");
    setSuccess("");
    if (values.password !== values.confirm) {
      setFormError("Mật khẩu nhập lại chưa khớp.");
      return;
    }
    setBusy(true);
    try {
      const { name, identity, password } = values;
      await api("/admin/users", { method: "POST", body: { name, identity, password } });
      closeForm();
      setSuccess("Đã tạo tài khoản chủ sân. Hãy cung cấp thông tin đăng nhập an toàn cho chủ sân.");
      setPage(1);
      setRefresh((value) => value + 1);
    } catch (err) {
      setFormError(err.message);
    } finally { setBusy(false); }
  }
  return <div className="container page-space page-enter">
    <div className="owner-header"><PageHeading title="Tài khoản">Danh sách tài khoản đã đăng ký trên hệ thống.</PageHeading>
      {!showForm && <button className="button button-primary" onClick={() => { setSuccess(""); setShowForm(true); }}><Plus size={17} /> Thêm chủ sân</button>}
    </div>
    {success && <div className="notice notice-success management-user-notice" role="status">{success}</div>}
    {showForm && <form className="panel form-stack management-user-form" onSubmit={createOwner}>
      <div><h2>Thêm tài khoản chủ sân</h2><p>Tài khoản này chỉ có quyền quản lý các sân của mình.</p></div>
      {formError && <ErrorNotice message={formError} />}
      <div className="form-grid">
        <label className="field"><span>Họ và tên</span><input required minLength={2} maxLength={80} autoComplete="name" value={values.name} onChange={set("name")} placeholder="Tên chủ sân" /></label>
        <label className="field"><span>Email hoặc số điện thoại</span><input required maxLength={254} autoComplete="username" value={values.identity} onChange={set("identity")} placeholder="Email hoặc số điện thoại" /></label>
        <div className="field"><label htmlFor="owner-initial-password">Mật khẩu ban đầu</label><span className="password-field"><input id="owner-initial-password" type={showPassword ? "text" : "password"} required minLength={8} maxLength={72} autoComplete="new-password" value={values.password} onChange={set("password")} placeholder="Tối thiểu 8 ký tự" /><button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></span></div>
        <label className="field"><span>Nhập lại mật khẩu</span><input type={showPassword ? "text" : "password"} required minLength={8} maxLength={72} autoComplete="new-password" value={values.confirm} onChange={set("confirm")} placeholder="Nhập lại mật khẩu" /></label>
      </div>
      <p>Cung cấp thông tin đăng nhập cho chủ sân bằng cách an toàn.</p>
      <div className="form-actions"><button type="button" className="button button-secondary" disabled={busy} onClick={closeForm}>Hủy</button><button className="button button-primary" disabled={busy}>{busy ? "Đang tạo..." : "Tạo tài khoản chủ sân"}</button></div>
    </form>}
    <LoadState data={data} error={error} />
    {data && <div className="panel management-table-panel"><div className="management-table-heading"><h2>Tất cả tài khoản</h2><span>{data.total} tài khoản</span></div>
      {data.users.length ? <div className="table-scroll"><table><thead><tr><th>Họ và tên</th><th>Email</th><th>Số điện thoại</th><th>Vai trò</th><th>Thao tác</th></tr></thead><tbody>{data.users.map((user) => <tr key={user._id}><td>{user.name}</td><td>{user.email || "—"}</td><td>{user.phone || "—"}</td><td>{roles[user.role] || user.role}</td><td>{user.role === "owner" ? <button type="button" className="text-link danger-text" onClick={() => askDelete(user)}>Xóa tài khoản</button> : "—"}</td></tr>)}</tbody></table></div> : <p className="muted">Chưa có tài khoản nào.</p>}
      <Pagination data={data} page={page} setPage={setPage} />
    </div>}
    <DeleteOwnerDialog owner={deleteTarget} owners={owners} loadingOwners={loadingOwners} ownersError={ownersError}
      transferTo={transferTo} onTransferChange={setTransferTo} busy={busy} error={deleteError}
      onCancel={() => setDeleteTarget(null)} onConfirm={deleteOwner} />
  </div>;
}

export function AdminBookings() {
  const [params] = useSearchParams();
  const bookingId = params.get("booking") || "";
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [cancelTarget, setCancelTarget] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const query = new URLSearchParams({ page: String(page) });
  if (bookingId) query.set("booking", bookingId);
  const { data, error } = useLiveData(`/admin/bookings?${query}`, refresh);
  useEffect(() => { setPage(1); }, [bookingId]);
  useEffect(() => {
    if (data && page > Math.max(1, data.pages)) setPage(Math.max(1, data.pages));
  }, [data, page]);

  async function approve(bookingId, venueDecision) {
    setBusy(true);
    setActionError("");
    try {
      await api(`/admin/bookings/${bookingId}/approve`, { method: "PATCH", body: venueDecision
        ? { venueDecision, venueChecked: venueDecision === "accept" } : { applyToGroup: true } });
      setRefresh((v) => v + 1);
    } catch (err) {
      setActionError(err.message);
    } finally { setBusy(false); }
  }

  async function confirmCancel() {
    if (!cancelTarget) return;
    setBusy(true);
    setActionError("");
    try {
      await api(`/admin/bookings/${cancelTarget._id}/cancel`, { method: "PATCH", body: { applyToGroup: true } });
      setCancelTarget(null);
      setRefresh((v) => v + 1);
    } catch (err) {
      setCancelTarget(null);
      setActionError(err.message);
    } finally { setBusy(false); }
  }

  return <div className="container page-space page-enter">
    <PageHeading title="Lịch đặt">Theo dõi lịch đặt, đổi giờ lịch đã xác nhận và xử lý yêu cầu hủy từ khách.</PageHeading>
    {bookingId && <p className="management-notification-filter">Đang xem lịch từ thông báo. <Link to="/admin/bookings">Xem tất cả lịch đặt</Link></p>}
    {(error || actionError) && <ErrorNotice message={error || actionError} />}
    {!data && !error && <div className="skeleton skeleton-detail" />}
    {data && <div className="panel management-table-panel"><div className="management-table-heading"><h2>Tất cả lịch đặt</h2><span>{data.total} đơn</span></div>
      {bookingId && !data.bookings.length
        ? <p className="muted">Lịch trong thông báo không còn tồn tại hoặc đã hết hạn.</p>
        : <ManagementBookingsTable bookings={data.bookings} busy={busy} onApprove={approve} onCancel={setCancelTarget} onEdit={setEditTarget} />}
      <Pagination data={data} page={page} setPage={setPage} />
    </div>}
    <ConfirmDialog open={Boolean(cancelTarget)} title="Xác nhận yêu cầu hủy?" confirmLabel="Xác nhận hủy" danger busy={busy} onCancel={() => setCancelTarget(null)} onConfirm={confirmCancel}>
      Chỉ những khung giờ khách đã yêu cầu hủy trong đơn {cancelTarget?.bookingCode || "này"} được hủy và mở lại. Việc hủy không tự động hoàn tiền.
    </ConfirmDialog>
    {editTarget && <AdminBookingEditDialog booking={editTarget} onClose={() => setEditTarget(null)}
      onSaved={() => { setEditTarget(null); setRefresh((value) => value + 1); }} />}
  </div>;
}
