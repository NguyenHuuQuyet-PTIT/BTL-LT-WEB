import { useEffect, useRef } from "react";
import { ErrorNotice } from "./Common";
import "./AssignCourtDialog.css";

export function AssignCourtDialog({ court, admin, owners, loadingOwners, ownersError, managerId, onManagerChange, busy, error, onCancel, onConfirm }) {
  const ref = useRef(null);
  useEffect(() => {
    if (court && !ref.current?.open) ref.current?.showModal();
    else if (!court && ref.current?.open) ref.current.close();
  }, [court]);

  return <dialog ref={ref} className="dialog assign-court-dialog" aria-labelledby="assign-court-title"
    onCancel={(event) => { event.preventDefault(); if (!busy) onCancel(); }}
    onClick={(event) => { if (event.target === ref.current && !busy) onCancel(); }}>
    {court && <div className="dialog-body">
      <h2 id="assign-court-title">Giao quyền quản lý sân</h2>
      <p><strong>{court.name}</strong> hiện do {court.owner?.name || "chưa có tài khoản"} quản lý.</p>
      <label className="field assign-court-recipient">
        <span>Tài khoản quản lý</span>
        <select value={managerId} onChange={(event) => onManagerChange(event.target.value)} disabled={busy || loadingOwners}>
          <option value="">Chọn tài khoản quản lý</option>
          {admin?.id && <option value={admin.id}>Admin hiện tại · {admin.name}</option>}
          {owners.map((owner) => <option key={owner._id} value={owner._id}>
            {owner.name}{owner.email || owner.phone ? ` · ${owner.email || owner.phone}` : ""}
          </option>)}
        </select>
      </label>
      {loadingOwners && <p>Đang tải danh sách tài khoản quản lý...</p>}
      {ownersError && <p>Không tải được danh sách quản lý. Bạn vẫn có thể giao sân về admin hiện tại.</p>}
      <p>Người nhận sẽ quản lý sân và xem lịch đặt, thông báo, doanh thu của sân này. Người quản lý trước sẽ không còn quyền với sân; lịch đặt vẫn được giữ lại.</p>
      {error && <ErrorNotice message={error} />}
      <div className="dialog-actions">
        <button type="button" className="button button-secondary" onClick={onCancel} disabled={busy}>Quay lại</button>
        <button type="button" className="button button-primary" onClick={onConfirm} disabled={busy || loadingOwners || !managerId}>
          {busy ? "Đang giao sân..." : "Giao sân"}
        </button>
      </div>
    </div>}
  </dialog>;
}
