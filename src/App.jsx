import { lazy, Suspense } from "react";
import {
  Link,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { useAuth } from "./AuthContext";
import { Layout } from "./components/Layout";
const Home = lazy(() => import("./pages/Home"));
const CourtDetail = lazy(() => import("./pages/CourtDetail"));
const Auth = lazy(() => import("./pages/Auth"));
const Cart = lazy(() => import("./pages/Cart"));
const Bookings = lazy(() => import("./pages/Bookings"));
const Account = lazy(() => import("./pages/Account"));
const OwnerCourts = lazy(() =>
  import("./pages/Owner").then((module) => ({ default: module.OwnerCourts })),
);
const CourtForm = lazy(() =>
  import("./pages/Owner").then((module) => ({ default: module.CourtForm })),
);
const OwnerStats = lazy(() =>
  import("./pages/Owner").then((module) => ({ default: module.OwnerStats })),
);

function Protected({ owner = false }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading)
    return (
      <div className="container page-space">
        <div className="skeleton skeleton-detail" />
      </div>
    );
  if (!user)
    return (
      <Navigate
        to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`}
        replace
      />
    );
  if (owner && user.role !== "owner")
    return (
      <div className="container page-space">
        <div className="empty-state">
          <h1>Chỉ dành cho chủ sân</h1>
          <p>Vui lòng sử dụng tài khoản chủ sân để mở trang này.</p>
          <Link className="button button-primary" to="/">
            Về trang chủ
          </Link>
        </div>
      </div>
    );
  return <Outlet />;
}

export default function App() {
  return (
    <Suspense
      fallback={
        <div className="container page-space">
          <div className="skeleton skeleton-detail" />
        </div>
      }
    >
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="courts/:id" element={<CourtDetail />} />
          <Route path="login" element={<Auth />} />
          <Route path="register" element={<Auth register />} />
          <Route path="cart" element={<Cart />} />
          <Route element={<Protected />}>
            <Route path="bookings" element={<Bookings />} />
            <Route path="account" element={<Account />} />
          </Route>
          <Route element={<Protected owner />}>
            <Route path="owner/courts" element={<OwnerCourts />} />
            <Route path="owner/courts/new" element={<CourtForm />} />
            <Route path="owner/courts/:id/edit" element={<CourtForm />} />
            <Route path="owner/stats" element={<OwnerStats />} />
          </Route>
          <Route
            path="*"
            element={
              <div className="container page-space">
                <div className="empty-state">
                  <h1>Không tìm thấy trang</h1>
                  <p>Trang bạn tìm có thể đã được thay đổi.</p>
                  <Link className="button button-primary" to="/">
                    Về trang chủ
                  </Link>
                </div>
              </div>
            }
          />
        </Route>
      </Routes>
    </Suspense>
  );
}
