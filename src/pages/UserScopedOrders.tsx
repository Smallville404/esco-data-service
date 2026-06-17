import { Navigate, useParams } from "react-router-dom";
import OrderManagement from "./OrderManagement";

/** Hidden route: full order management scoped to one user (from User Management). */
export default function UserScopedOrders() {
  const { userId } = useParams<{ userId: string }>();
  if (!userId) return <Navigate to="/user-management" replace />;
  return <OrderManagement scopedUserId={userId} backHref="/user-management" />;
}
