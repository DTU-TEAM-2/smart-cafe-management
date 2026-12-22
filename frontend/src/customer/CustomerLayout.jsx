import { guestSessionStatusCopy, useCustomer } from "./CustomerContext.jsx";
import CustomerDock from "./CustomerDock.jsx";
import CustomerMenuView from "./CustomerMenuView.jsx";
import CustomerCartView from "./CustomerCartView.jsx";
import ActiveOrdersView from "./ActiveOrdersView.jsx";
import ServiceRequestsView from "./ServiceRequestsView.jsx";
import FeedbackView from "./FeedbackView.jsx";
import GamesHubPage from "../games/GamesHubPage.jsx";
import OrderResultModal from "./OrderResultModal.jsx";
import "./customer.css";

const WEB_TABS = [
  { key: "menu", label: "Thực đơn" },
  { key: "cart", label: "Giỏ hàng" },
  { key: "orders", label: "Đơn món" },
  { key: "service", label: "Gọi phục vụ" },
  { key: "games", label: "Giải trí" },
  { key: "feedback", label: "Đánh giá" },
];

export default function CustomerLayout({ onNavigateHome, embeddedInSite = false }) {
  const {
    currentTab,
    setCurrentTab,
    session,
    sessionClosedReason,
    cartCount,
    orders,
    orderModalResult,
    setOrderModalResult,
    submitOrder,
  } = useCustomer();

  const hasActiveOrders = orders.length > 0;
  const tableBadgeText = sessionClosedReason
    ? "CHỈ XEM THỰC ĐƠN"
    : session?.tableNumber
      ? `BÀN ${session.tableNumber}`
      : "KHÁCH VÃNG LAI";

  return (
    <div className={`c-container${embeddedInSite ? " is-embedded" : ""}`}>
      {embeddedInSite ? (
        <div className="c-web-toolbar" role="region" aria-label="Điều hướng khu vực khách hàng">
          <div className="c-web-toolbar-left">
            <span className={`c-table-badge${session?.tableNumber && !sessionClosedReason ? " is-live" : ""}`}>
              <span className="c-table-badge-dot" aria-hidden="true" />
              <span>{tableBadgeText}</span>
            </span>
          </div>

          <nav className="c-web-tabs" aria-label="Các mục thực đơn và dịch vụ">
            {WEB_TABS.map((tab) => {
              const active = currentTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  className={`c-web-tab${active ? " is-active" : ""}`}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setCurrentTab(tab.key)}
                >
                  <span>{tab.label}</span>
                  {tab.key === "cart" && cartCount > 0 ? (
                    <span className="c-web-tab-badge">{cartCount}</span>
                  ) : null}
                  {tab.key === "orders" && hasActiveOrders ? (
                    <span className="c-web-tab-dot" aria-hidden="true" />
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>
      ) : (
        <header className="c-header">
          <div className="c-brand">
            {onNavigateHome && (
              <button
                type="button"
                className="c-btn-icon c-back-arrow"
                title="Quay về trang chủ"
                onClick={onNavigateHome}
                aria-label="Về trang chủ"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M19 12H5m6-6-6 6 6 6" />
                </svg>
              </button>
            )}
            <a href="#customer" className="c-brand-logo" onClick={() => setCurrentTab("menu")}>
              LECKER
            </a>
            <span className="c-table-badge">{tableBadgeText}</span>
          </div>
        </header>
      )}

      {/* Session status banner */}
      {(!session?.token || sessionClosedReason) && (
        <div className="c-session-banner" role="status">
          <span>
            {sessionClosedReason ? (
              <>
                <strong>{guestSessionStatusCopy(sessionClosedReason)}.</strong>{" "}
                Bạn vẫn có thể xem thực đơn và thông tin đã lưu. Hãy xin mã mới từ nhân viên; nếu chưa rõ đơn trước đã gửi chưa, nhờ nhân viên kiểm tra trước khi đặt lại.
              </>
            ) : (
              "Chưa có phiên phục vụ tại bàn. Bạn vẫn có thể xem đầy đủ thực đơn; hãy quét mã QR tại bàn hoặc liên hệ nhân viên để đặt món trực tiếp."
            )}
          </span>
        </div>
      )}

      {/* Main Tab View */}
      <div className="c-stage">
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
        {currentTab === "games" && <GamesHubPage embedded />}
        {currentTab === "feedback" && (
          <FeedbackView onNavigateMenu={() => setCurrentTab("menu")} />
        )}
      </div>

      {/* Bottom Dock (mobile-only when embedded in desktop SiteLayout) */}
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
