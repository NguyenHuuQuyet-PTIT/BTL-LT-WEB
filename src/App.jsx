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
import { ManagementLayout } from "./components/ManagementLayout";
import { APP_PORTAL } from "./lib/portal";
const Home = lazy(() => import("./pages/Home"));
const CourtDetail = lazy(() => import("./pages/CourtDetail"));
const Auth = lazy(() => import("./pages/Auth"));
const Cart = lazy(() => import("./pages/Cart"));
const Bookings = lazy(() => import("./pages/Bookings"));
const Account = lazy(() => import("./pages/Account"));
const Community = lazy(() => import("./pages/Community"));
const Teams = lazy(() => import("./pages/Teams"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const GooglePending = lazy(() => import("./pages/GoogleConfirmation").then((module) => ({ default: module.GooglePending })));
const GoogleConfirmation = lazy(() => import("./pages/GoogleConfirmation").then((module) => ({ default: module.GoogleConfirmation })));
const TournamentList = lazy(() => import("./pages/Tournaments").then((module) => ({ default: module.TournamentList })));
const TournamentDetail = lazy(() => import("./pages/Tournaments").then((module) => ({ default: module.TournamentDetail })));
const ManageTournamentList = lazy(() => import("./pages/ManageTournaments").then((module) => ({ default: module.ManageTournamentList })));
const ManageTournamentCreate = lazy(() => import("./pages/ManageTournaments").then((module) => ({ default: module.ManageTournamentCreate })));
const ManageTournamentDetail = lazy(() => import("./pages/ManageTournaments").then((module) => ({ default: module.ManageTournamentDetail })));
const OwnerCourts = lazy(() =>
  import("./pages/Owner").then((module) => ({ default: module.OwnerCourts })),
);
const CourtForm = lazy(() =>
  import("./pages/Owner").then((module) => ({ default: module.CourtForm })),
);
const OwnerStats = lazy(() =>
  import("./pages/Owner").then((module) => ({ default: module.OwnerStats })),
);
const OwnerRevenue = lazy(() =>
  import("./pages/Owner").then((module) => ({ default: module.OwnerRevenue })),
);
const OwnerBookings = lazy(() =>
  import("./pages/Owner").then((module) => ({ default: module.OwnerBookings })),
);
const OwnerSchedule = lazy(() =>
  import("./pages/Owner").then((module) => ({ default: module.OwnerSchedule })),
);
const AdminOverview = lazy(() => import("./pages/Admin").then((module) => ({ default: module.AdminOverview })));
const AdminRevenue = lazy(() => import("./pages/Admin").then((module) => ({ default: module.AdminRevenue })));
const AdminCourts = lazy(() => import("./pages/Admin").then((module) => ({ default: module.AdminCourts })));
const AdminUsers = lazy(() => import("./pages/Admin").then((module) => ({ default: module.AdminUsers })));
const AdminBookings = lazy(() => import("./pages/Admin").then((module) => ({ default: module.AdminBookings })));
const AdminCoupons = lazy(() => import("./pages/AdminCoupons"));

function Protected({ roles, management = false }) {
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
        to={`${management ? "/owner/login" : "/login"}?next=${encodeURIComponent(location.pathname + location.search)}`}
        replace
      />
    );
  if (roles && !roles.includes(user.role))
    return (
      <div className="container page-space">
        <div className="empty-state">
          <h1>Bạn không có quyền truy cập</h1>
          <p>Trang này không thuộc phạm vi quản lý của tài khoản hiện tại.</p>
          <Link className="button button-primary" to={management ? "/owner" : "/"}>
            {management ? "Về khu quản lý" : "Về trang chủ"}
          </Link>
        </div>
      </div>
    );
  return <Outlet />;
}

function ManagementHome() {
  const { user } = useAuth();
  return <Navigate to={user.role === "admin" ? "/admin" : "/owner/stats"} replace />;
}

function CartRoute() {
  const { user, loading } = useAuth();
  return <Cart key={loading ? "loading" : user?.id || "guest"} />;
}

function NotFound({ management = false }) {
  return <div className="container page-space"><div className="empty-state"><h1>Không tìm thấy trang</h1>
    <p>Trang bạn tìm có thể đã được thay đổi.</p>
    <Link className="button button-primary" to={management ? "/owner" : "/"}>{management ? "Về khu quản lý" : "Về trang chủ"}</Link>
  </div></div>;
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
      {APP_PORTAL === "management" ? <div className="management-portal"><Routes>
        <Route index element={<Navigate to="/owner" replace />} />
        <Route path="owner/login" element={<Auth management />} />
        <Route path="owner/forgot-password" element={<ForgotPassword management />} />
        <Route element={<Protected management roles={["owner", "admin"]} />}>
          <Route element={<ManagementLayout />}>
            <Route path="owner" element={<ManagementHome />} />
            <Route element={<Protected management roles={["owner"]} />}>
              <Route path="owner/courts" element={<OwnerCourts />} />
              <Route path="owner/courts/new" element={<CourtForm />} />
              <Route path="owner/courts/:id/edit" element={<CourtForm />} />
              <Route path="owner/schedule" element={<OwnerSchedule />} />
              <Route path="owner/stats" element={<OwnerStats />} />
              <Route path="owner/revenue" element={<OwnerRevenue />} />
              <Route path="owner/bookings" element={<OwnerBookings />} />
              <Route path="owner/tournaments" element={<ManageTournamentList />} />
              <Route path="owner/tournaments/new" element={<ManageTournamentCreate />} />
              <Route path="owner/tournaments/:id" element={<ManageTournamentDetail />} />
              <Route path="owner/tournaments/:id/bracket" element={<ManageTournamentDetail view="bracket" />} />
              <Route path="owner/tournaments/:id/schedule" element={<ManageTournamentDetail view="schedule" />} />
              <Route path="owner/account" element={<Account management />} />
            </Route>
            <Route element={<Protected management roles={["admin"]} />}>
              <Route path="admin" element={<AdminOverview />} />
              <Route path="admin/revenue" element={<AdminRevenue />} />
              <Route path="admin/courts" element={<AdminCourts />} />
              <Route path="admin/courts/new" element={<CourtForm admin />} />
              <Route path="admin/courts/:id/edit" element={<CourtForm admin />} />
              <Route path="admin/schedule" element={<OwnerSchedule admin />} />
              <Route path="admin/bookings" element={<AdminBookings />} />
              <Route path="admin/coupons" element={<AdminCoupons />} />
              <Route path="admin/tournaments" element={<ManageTournamentList admin />} />
              <Route path="admin/tournaments/new" element={<ManageTournamentCreate admin />} />
              <Route path="admin/tournaments/:id" element={<ManageTournamentDetail admin />} />
              <Route path="admin/tournaments/:id/bracket" element={<ManageTournamentDetail admin view="bracket" />} />
              <Route path="admin/tournaments/:id/schedule" element={<ManageTournamentDetail admin view="schedule" />} />
              <Route path="admin/users" element={<AdminUsers />} />
              <Route path="admin/account" element={<Account management />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<NotFound management />} />
      </Routes></div> : <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="courts/:id" element={<CourtDetail />} />
          <Route path="tournaments" element={<TournamentList />} />
          <Route path="tournaments/:id" element={<TournamentDetail />} />
          <Route path="tournaments/:id/bracket" element={<TournamentDetail bracket />} />
          <Route path="login" element={<Auth />} />
          <Route path="register" element={<Auth register />} />
          <Route path="forgot-password" element={<ForgotPassword />} />
          <Route path="google/pending" element={<GooglePending />} />
          <Route path="google/verify" element={<GoogleConfirmation />} />
          <Route path="cart" element={<CartRoute />} />
          <Route element={<Protected />}>
            <Route path="bookings" element={<Bookings />} />
            <Route path="account" element={<Account />} />
            <Route path="community" element={<Community />} />
            <Route path="teams" element={<Teams />} />
          </Route>
          <Route
            path="*"
            element={<NotFound />}
          />
        </Route>
      </Routes>}
    </Suspense>
  );
}
