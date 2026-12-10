
import { useEffect, useState } from "react";

import "./AdminReviews.css";

function AdminReviews({ onBack }) {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatingId, setUpdatingId] = useState(null);

  useEffect(() => {
    let active = true;

    const loadReviews = async () => {
      setLoading(true);

      try {
        const response = await fetch("/api/admin/reviews", {
          credentials: "same-origin",
          cache: "no-store"
        });

        const data = await response.json();

        if (!response.ok || !data.success || !Array.isArray(data.reviews)) {
          throw new Error(data.message || "Unable to load reviews.");
        }

        if (active) {
          setReviews(data.reviews);
          setError("");
        }

      } catch (error) {
        console.error("Failed to load reviews:", error);

        if (active) {
          setError("Unable to load reviews.");
        }

      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadReviews();

    return () => {
      active = false;
    };
  }, []);

  const updateReviewStatus = async (id, status) => {
    setUpdatingId(id);
    setError("");

    try {
      const response = await fetch(
        "/api/admin/reviews/" + encodeURIComponent(id) + "/status",
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ status })
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success || !data.review) {
        throw new Error(data.message || "Unable to update review.");
      }

      setReviews((current) =>
        current.map((review) =>
          review.id === id ? data.review : review
        )
      );

    } catch (error) {
      console.error("Failed to update review:", error);
      setError("Unable to update review status.");

    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="admin-reviews">
      <header className="admin-reviews-header">
        <div>
          <p>GANGA BAKERY</p>
          <h1>Customer Reviews</h1>
        </div>

        <button
          className="admin-reviews-back"
          onClick={onBack}
        >
          ← Back to Dashboard
        </button>
      </header>

      <main className="admin-reviews-content">
        {loading && <p>Loading reviews...</p>}

        {error && <p role="alert">{error}</p>}

        {!loading && reviews.length === 0 && !error && (
          <div className="reviews-empty">
            <h2>No Reviews Yet</h2>
            <p>
              Customer reviews submitted through the website
              will appear here.
            </p>
          </div>
        )}

        {!loading && reviews.length > 0 && (
          <div className="admin-reviews-list">
            {reviews.map((item) => (
              <div className="admin-review-card" key={item.id}>
                <div className="admin-review-top">
                  <div>
                    <h2>{item.name}</h2>
                    <span>
                      {item.location || "Location not provided"}
                    </span>
                  </div>

                  <div className="admin-review-rating">
                    {"★".repeat(item.rating)}
                    {"☆".repeat(5 - item.rating)}
                  </div>
                </div>

                <p className="admin-review-text">
                  “{item.review}”
                </p>

                <div className="admin-review-status">
                  Status: <strong>{item.status}</strong>
                </div>

                <div className="admin-review-actions">
                  <button
                    className="approve-review"
                    disabled={updatingId !== null}
                    onClick={() =>
                      updateReviewStatus(item.id, "approved")
                    }
                  >
                    {updatingId === item.id
                      ? "Saving..."
                      : "Approve"}
                  </button>

                  <button
                    className="reject-review"
                    disabled={updatingId !== null}
                    onClick={() =>
                      updateReviewStatus(item.id, "rejected")
                    }
                  >
                    {updatingId === item.id
                      ? "Saving..."
                      : "Reject"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

export default AdminReviews;
