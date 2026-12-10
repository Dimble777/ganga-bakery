
import "./OrderCTA.css";

function OrderCTA() {
  const handleOrderOnline = () => {
    window.location.href =
      "https://gangabakers.in/online-order";
  };

  return (
    <section className="order-cta">
      <div className="order-cta-content">

        <p className="order-cta-label">
          MADE FRESH FOR YOU
        </p>

        <h2>
          Something Sweet
          <br />
          Is Waiting For You
        </h2>

        <div className="order-cta-line">
          <span></span>
          <strong>✦</strong>
          <span></span>
        </div>

        <p className="order-cta-text">
          From everyday treats to unforgettable celebrations,
          discover something delicious at Ganga Bakery.
        </p>

        <div className="order-cta-buttons">
          <button
            type="button"
            className="cta-order-btn"
            onClick={handleOrderOnline}
          >
            Order Online
          </button>
        </div>

      </div>
    </section>
  );
}

export default OrderCTA;
