import { useMemo } from "react";
import { useAuth } from "../auth/AuthContext.jsx";
import TableManagementPreview from "./TableManagementPreview.jsx";

export default function TableManagementPage({ authorization, onForbidden, ...props }) {
  const { captureSession, isCurrentSession, expireSession, retryVerification, sessionGeneration } = useAuth();
  const onAccessDenied = useMemo(() => {
    const snapshot = captureSession();
    return status => {
      if (authorization !== `Bearer ${snapshot.token}` || !isCurrentSession(snapshot)) return;
      if (status === 401) expireSession(snapshot);
      else { onForbidden(); retryVerification(); }
    };
  }, [authorization, captureSession, isCurrentSession, expireSession, retryVerification, sessionGeneration, onForbidden]);
  return <TableManagementPreview {...props} authorization={authorization} onAccessDenied={onAccessDenied} />;
}
