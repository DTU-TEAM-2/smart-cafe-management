import { guestSessionStatusCopy, useCustomer } from "./CustomerContext.jsx";
import CustomerDock from "./CustomerDock.jsx";
import CustomerMenuView from "./CustomerMenuView.jsx";
import CustomerCartView from "./CustomerCartView.jsx";
import ActiveOrdersView from "./ActiveOrdersView.jsx";
import ServiceRequestsView from "./ServiceRequestsView.jsx";
import FeedbackView from "./FeedbackView.jsx";
import OrderResultModal from "./OrderResultModal.jsx";
import "./customer.css";

export default function CustomerLayout({ onNavigateHome }) {
  const {
    currentTab,
    setCurrentTab,
    session,
    sessionClosedReason,
    orderModalResult,
    setOrderModalResult,
    submitOrder,
  } = useCustomer();

  return (
    <div className="c-container">
      {/* Header */}
      <header className="c-header">
        <div className="c-brand">
          <a href="#customer" className="c-brand-logo" onClick={() => setCurrentTab("menu")}>
            LECKER
          </a>
          <span className="c-table-badge">
            {sessionClosedReason ? "CHỈ XEM THỰC ĐƠN" : session?.tableNumber ? `BÀN ${session.tableNumber}` : "KHÁCH VÃNG LAI"}
          </span>
        </div>

        <div className="c-header-actions">
          {onNavigateHome && (
            <button
              type="button"
              className="c-btn-icon"
              title="Về trang chủ"
              onClick={onNavigateHome}
              aria-label="Về trang chủ"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                <polyline points="9 22 9 12 15 12 15 22" />
              </svg>
            </button>
          )}
        </div>
      </header>

      {/* Notice if unauthenticated */}
      {(!session?.token || sessionClosedReason) && (
        <div
          role="status"
          style={{
            background: "rgba(213, 169, 83, 0.12)",
            borderBottom: "1px solid rgba(213, 169, 83, 0.25)",
            padding: "8px 16px",
            fontSize: "12px",
            color: "#f1bf77",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span>{sessionClosedReason ? <>
            <strong>{guestSessionStatusCopy(sessionClosedReason)}.</strong>{" "}
            Bạn vẫn có thể xem thực đơn và thông tin đã lưu. Hãy xin mã mới từ nhân viên; nếu chưa rõ đơn trước đã gửi chưa, nhờ nhân viên kiểm tra trước khi đặt lại.
          </> : "Chưa có phiên phục vụ tại bàn. Bạn vẫn có thể xem thực đơn; hãy liên hệ trực tiếp với nhân viên để đặt món hoặc yêu cầu hỗ trợ."}</span>
        </div>
      )}

      {/* Main Tab View */}
      <main style={{ flex: 1, display: "flex", flexDirection: "column" }}>
        {currentTab === "menu" && <CustomerMenuView />}
        {currentTab === "cart" && (
          <CustomerCartView
            onNavigateMenu={() => setCurrentTab("menu")}
            onNavigateOrders={() => setCurrentTab("orders")}
          />
        )}
        {currentTab === "orders" && (
          <ActiveOrdersView onNavigateMenu={() => setCurrentTab("menu")} />
        )}
        {currentTab === "service" && (
          <ServiceRequestsView onNavigateFeedback={() => setCurrentTab("feedback")} />
        )}
        {currentTab === "feedback" && (
          <FeedbackView onNavigateMenu={() => setCurrentTab("menu")} />
        )}
      </main>

      {/* Bottom Dock */}
      <CustomerDock />

      {/* Global Order Result Modal */}
      {orderModalResult && (
        <OrderResultModal
          status={orderModalResult.status}
          title={orderModalResult.title}
          detail={orderModalResult.detail}
          primaryText={orderModalResult.status === "success" ? "XEM ĐƠN MÓN" : orderModalResult.action === "reviewPrices" ? "XEM LẠI GIỎ" : "THỬ LẠI"}
          secondaryText={orderModalResult.status === "success" ? "TIẾP TỤC CHỌN MÓN" : "ĐÓNG"}
          onPrimaryAction={
            orderModalResult.status === "success"
              ? () => {
                  setOrderModalResult(null);
                  setCurrentTab("orders");
                }
              : orderModalResult.action === "reviewPrices"
              ? () => {
                  setOrderModalResult(null);
                  setCurrentTab("cart");
                }
              : (orderModalResult.action === "requiresSession" || sessionClosedReason) ? undefined
              : () => {
                  setOrderModalResult(null);
                  submitOrder();
                }
          }
          onSecondaryAction={orderModalResult.status === "success" ? () => {
            setOrderModalResult(null);
            setCurrentTab("menu");
          } : undefined}
          onClose={() => setOrderModalResult(null)}
        />
      )}
    </div>
  );
}
