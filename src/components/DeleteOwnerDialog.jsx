import { useEffect, useRef } from "react";
import { ErrorNotice } from "./Common";
import "./DeleteOwnerDialog.css";

export function DeleteOwnerDialog({ owner, owners, loadingOwners, ownersError, transferTo, onTransferChange, busy, error, onCancel, onConfirm }) {
  const ref = useRef(null);
  useEffect(() => {
    if (owner && !ref.current?.open) ref.current?.showModal();
    else if (!owner && ref.current?.open) ref.current.close();
  }, [owner]);

  return <dialog ref={ref} className="dialog delete-owner-dialog" aria-labelledby="delete-owner-title"
    onCancel={(event) => { event.preventDefault(); if (!busy) onCancel(); }}
    onClick={(event) => { if (event.target === ref.current && !busy) onCancel(); }}>
    {owner && <div className="dialog-body">
      <h2 id="delete-owner-title">Xóa tài khoản chủ sân?</h2>
      <p><strong>{owner.name}</strong>{owner.email || owner.phone ? ` · ${owner.email || owner.phone}` : ""} sẽ không thể đăng nhập lại bằng tài khoản này.</p>
      <p>Hiện có <strong>{owner.courtCount} sân</strong> thuộc tài khoản. Sân, lịch đặt và doanh thu được giữ lại; tất cả sân sẽ chuyển cho người tiếp nhận.</p>
      <label className="field delete-owner-recipient">
        <span>Chuyển sân cho</span>
        <select value={transferTo} onChange={(event) => onTransferChange(event.target.value)} disabled={busy || loadingOwners}>
          <option value="">Admin hiện tại</option>
          {owners.filter((item) => item._id !== owner._id).map((item) => <option key={item._id} value={item._id}>
            {item.name}{item.email || item.phone ? ` · ${item.email || item.phone}` : ""}
          </option>)}
        </select>
      </label>
      {loadingOwners && <p>Đang tải danh sách người tiếp nhận...</p>}
      {ownersError && <p>Không tải được danh sách chủ sân; bạn vẫn có thể chuyển sân về admin hiện tại.</p>}
      <p>Thông tin đăng nhập của tài khoản sẽ bị xóa. Không thể hoàn tác thao tác này.</p>
      {error && <ErrorNotice message={error} />}
      <div className="dialog-actions">
        <button type="button" className="button button-secondary" onClick={onCancel} disabled={busy}>Quay lại</button>
        <button type="button" className="button button-danger" onClick={onConfirm} disabled={busy || loadingOwners}>
          {busy ? "Đang xóa..." : "Xóa tài khoản"}
        </button>
      </div>
    </div>}
  </dialog>;
}
