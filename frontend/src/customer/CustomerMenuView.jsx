import { useState, useEffect, useCallback, useRef } from "react";
import { useCustomer, formatVnd } from "./CustomerContext.jsx";
import { fetchCategories, fetchMenuItems } from "./customerApi.js";
import ItemDetailModal from "./ItemDetailModal.jsx";

export default function CustomerMenuView() {
  const { addToCart, selectedItemForDetail, setSelectedItemForDetail, isSubmittingOrder, session, sessionClosedReason } = useCustomer();
  const [toast, setToast] = useState("");
  const [brokenImages, setBrokenImages] = useState(() => new Set());
  const toastTimer = useRef(null);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  function markImageBroken(id) {
    setBrokenImages((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }

  function handleQuickAdd(item) {
    addToCart(item, 1);
    setToast(`Đã thêm "${item.name}" vào giỏ hàng`);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 2200);
  }
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [activeCategoryId, setActiveCategoryId] = useState(null);
  const [keyword, setKeyword] = useState("");
  const [availableOnly, setAvailableOnly] = useState(true);
  const [totalElements, setTotalElements] = useState(0);
  const [nextPage, setNextPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);
  const [firstPageAttempt, setFirstPageAttempt] = useState(0);
  const filterRequest = useRef(null);

  const PAGE_SIZE = 20;

  // Load categories
  useEffect(() => {
    let mounted = true;
    fetchCategories()
      .then((data) => {
        if (mounted) setCategories(Array.isArray(data) ? data : []);
      })
      .catch((err) => {
        if (mounted) console.warn("Failed to load categories:", err.message);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Load items (page 0) whenever category, keyword or available filter changes
  useEffect(() => {
    const controller = new AbortController();
    filterRequest.current = controller;
    setLoading(true);
    setItems([]);
    setTotalElements(0);
    setNextPage(1);
    setLoadingMore(false);
    setError(null);

    const delay = keyword ? 150 : 0;
    const timer = setTimeout(() => {
      fetchMenuItems({
        categoryId: activeCategoryId,
        keyword: keyword.trim() || undefined,
        availableOnly,
        page: 0,
        size: PAGE_SIZE,
        signal: controller.signal,
      })
        .then((data) => {
          if (!controller.signal.aborted) {
            setTotalElements(data.totalElements);
            setItems(data.content);
            setLoading(false);
            setLoadingMore(false);
          }
        })
        .catch((err) => {
          if (!controller.signal.aborted) {
            setError(err.message || "Không thể tải thực đơn. Vui lòng thử lại.");
            setLoading(false);
            setLoadingMore(false);
          }
        });
    }, delay);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [activeCategoryId, keyword, availableOnly, firstPageAttempt]);

  // Load next page: only advance after success; retry exact failed page on error
  const handleLoadMore = useCallback(() => {
    if (loadingMore || loading) return;
    const signal = filterRequest.current?.signal;
    if (!signal || signal.aborted) return;
    setLoadingMore(true);
    setError(null);
    fetchMenuItems({
      categoryId: activeCategoryId,
      keyword: keyword.trim() || undefined,
      availableOnly,
      page: nextPage,
      size: PAGE_SIZE,
      signal,
    })
      .then((data) => {
        if (signal.aborted) return;
        setTotalElements(data.totalElements);
        setNextPage(nextPage + 1);
        setItems((prev) => {
          const existingIds = new Set(prev.map(it => String(it.id)));
          const nonDuplicates = data.content.filter(it => !existingIds.has(String(it.id)));
          return [...prev, ...nonDuplicates];
        });
        setLoadingMore(false);
      })
      .catch((err) => {
        if (signal.aborted) return;
        setError(err.message || "Không thể tải thêm món. Vui lòng bấm thử lại.");
        setLoadingMore(false);
      });
  }, [loadingMore, loading, nextPage, activeCategoryId, keyword, availableOnly]);

  const morePages = nextPage * PAGE_SIZE < totalElements;
  const catalogChanged = !loading && !error && !morePages && items.length !== totalElements;

  return (
    <div className="c-content">
      {/* Specialty Coffee Hero Banner */}
      <section className="c-menu-hero" aria-label="Giới thiệu thực đơn">
        <div className="c-menu-hero-copy">
          <span className="c-menu-eyebrow">THỰC ĐƠN ĐẶC TRƯNG LECKER</span>
          <h1 className="c-title">Thực đơn hôm nay</h1>
          <p className="c-subtitle">
            {session?.token && !sessionClosedReason
              ? "Chọn món yêu thích và thêm vào giỏ để gửi trực tiếp tới quầy bar"
              : "Khám phá thực đơn cà phê thủ công, trà trái cây & bánh ngọt mới mỗi ngày · Quét mã QR tại bàn để đặt món trực tiếp"}
          </p>
        </div>
        <div className="c-menu-hero-photo" aria-hidden="true">
          <img src="/images/coffee-cup.jpg" alt="" />
        </div>
      </section>
      {toast && (
        <div className="c-add-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}

      {/* Search Input */}
      <div className="c-search-bar">
        <svg className="c-search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input
          type="search"
          className="c-search-input"
          placeholder="Tìm kiếm cà phê, trà, bánh..."
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          aria-label="Tìm kiếm món"
        />
      </div>

      {/* Categories Row */}
      <div className="c-categories-row" role="tablist" aria-label="Danh mục món">
        <button
          type="button"
          role="tab"
          aria-selected={activeCategoryId === null}
          className={`c-category-pill ${activeCategoryId === null ? "active" : ""}`}
          onClick={() => setActiveCategoryId(null)}
        >
          Tất cả
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            role="tab"
            aria-selected={activeCategoryId === String(cat.id)}
            className={`c-category-pill ${activeCategoryId === String(cat.id) ? "active" : ""}`}
            onClick={() => setActiveCategoryId(String(cat.id))}
          >
            {cat.name} {cat.activeItemCount ? `(${cat.activeItemCount})` : ""}
          </button>
        ))}
      </div>

      {/* Available Only Filter */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
        <span style={{ fontSize: "12px", color: "#b9aa98" }}>
          Hiển thị: <strong>{totalElements > 20 ? `${items.length}/${totalElements}` : items.length} món</strong>
        </span>
        <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "12px", color: "#b9aa98", cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={availableOnly}
            onChange={(e) => setAvailableOnly(e.target.checked)}
            style={{ accentColor: "#d5a953" }}
          />
          Chỉ món có sẵn
        </label>
      </div>

      {/* Error state */}
      {error && (
        <div role="alert" style={{ background: "rgba(220, 53, 69, 0.15)", border: "1px solid #dc3545", borderRadius: "10px", padding: "12px", marginBottom: "16px", color: "#ff8b8b", fontSize: "13px" }}>
          <p>{error}</p>
          {!loading && items.length === 0 && <button type="button" className="c-btn-primary"
            onClick={() => setFirstPageAttempt(value => value + 1)}>THỬ LẠI THỰC ĐƠN</button>}
        </div>
      )}

      {/* Loading Skeletons (only on initial empty load) */}
      {loading && items.length === 0 && (
        <div className="c-menu-grid">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="c-item-card" style={{ opacity: 0.6 }}>
              <div className="c-item-thumb-placeholder" style={{ animation: "pulse 1.5s infinite" }}>
                <span style={{ fontSize: "11px", color: "#8c7e70" }}>Đang tải...</span>
              </div>
              <div className="c-item-info">
                <div style={{ height: "14px", background: "#241e1a", borderRadius: "4px", marginBottom: "6px", width: "80%" }} />
                <div style={{ height: "12px", background: "#241e1a", borderRadius: "4px", width: "50%" }} />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && items.length === 0 && (
        <div className="c-empty-state">
          <svg className="c-empty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="12" cy="12" r="10" />
            <line x1="8" y1="12" x2="16" y2="12" />
          </svg>
          <h3 className="c-title" style={{ fontSize: "16px" }}>Không tìm thấy món</h3>
          <p className="c-subtitle">Vui lòng thử tìm kiếm với từ khóa hoặc danh mục khác.</p>
        </div>
      )}

      {/* Menu Grid */}
      {items.length > 0 && (
        <div
          className="c-menu-grid"
          aria-busy={loading}
          style={loading ? { opacity: 0.65, transition: "opacity 0.15s ease" } : { transition: "opacity 0.15s ease" }}
        >
          {items.map((item, idx) => (
            <article key={item.id} className="c-item-card">
              <div className="c-item-media">
                {item.imageUrl && !brokenImages.has(String(item.id)) ? (
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    className="c-item-thumb"
                    loading={idx < 8 ? "eager" : "lazy"}
                    onError={() => markImageBroken(String(item.id))}
                  />
                ) : (
                  <div className="c-item-thumb-placeholder">
                    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M18 8h1a4 4 0 0 1 0 8h-1M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z" />
                      <line x1="6" y1="1" x2="6" y2="4" />
                      <line x1="10" y1="1" x2="10" y2="4" />
                      <line x1="14" y1="1" x2="14" y2="4" />
                    </svg>
                  </div>
                )}
              </div>

              <div className="c-item-info">
                <span className="c-item-category">{item.categoryName || "Thực đơn"}</span>
                <h2 className="c-item-name">
                  <button
                    type="button"
                    className="c-item-detail-trigger"
                    aria-label={`Xem chi tiết ${item.name}`}
                    aria-haspopup="dialog"
                    onClick={() => setSelectedItemForDetail(item)}
                  >
                    {item.name}
                  </button>
                </h2>
                <div className="c-item-bottom">
                  <span className="c-item-price">{formatVnd(item.price)}</span>
                  <button
                    type="button"
                    className="c-btn-add"
                    onClick={() => handleQuickAdd(item)}
                    aria-label={item.available === false ? `${item.name} tạm hết` : `Thêm ${item.name} vào giỏ hàng`}
                    disabled={item.available === false || isSubmittingOrder}
                  >
                    {item.available === false ? "—" : <><span className="c-btn-add-label">Thêm</span><span aria-hidden="true">+</span></>}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Load More Button */}
      {catalogChanged && <div role="status">
        <p>Thực đơn vừa thay đổi trong lúc tải. Làm mới để xem đủ món.</p>
        <button type="button" className="c-btn-primary" onClick={() => setFirstPageAttempt(value => value + 1)}>
          LÀM MỚI THỰC ĐƠN
        </button>
      </div>}
      {!loading && items.length > 0 && morePages && (
        <div style={{ marginTop: "20px", marginBottom: "12px", textAlign: "center" }}>
          <button
            type="button"
            className="c-btn-primary"
            style={{
              background: "transparent",
              border: "1px solid #d5a953",
              color: "#d5a953",
              padding: "12px 20px",
              fontSize: "13px",
              letterSpacing: "0.05em",
            }}
            onClick={handleLoadMore}
            disabled={loadingMore}
          >
            {loadingMore ? "ĐANG TẢI THÊM MÓN..." : `XEM THÊM MÓN (${items.length}/${totalElements})`}
          </button>
        </div>
      )}

      {/* Detail Modal */}
      {selectedItemForDetail && (
        <ItemDetailModal
          item={selectedItemForDetail}
          onClose={() => setSelectedItemForDetail(null)}
        />
      )}
    </div>
  );
}
