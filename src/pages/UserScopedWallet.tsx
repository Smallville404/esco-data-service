import { Navigate, useParams } from "react-router-dom";
import UserTransactionHistory from "./UserTransactionHistory";

/** Hidden route: wallet history for one user (from User Management). */
export default function UserScopedWallet() {
  const { userId } = useParams<{ userId: string }>();
  if (!userId) return <Navigate to="/user-management" replace />;
  return <UserTransactionHistory backHref="/user-management" />;
}
