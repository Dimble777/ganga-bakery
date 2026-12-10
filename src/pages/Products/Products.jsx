
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import { getProductImageUrl } from "../../utils/productStorage";
import "./Products.css";

function Products() {
  const navigate = useNavigate();

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      setLoading(true);
      setErrorMessage("");

      try {
        const [productsResult, categoriesResult] =
          await Promise.allSettled([
            fetch("/api/products", {
              cache: "no-store"
            }).then(async (response) => {
              if (!response.ok) {
                throw new Error("Unable to load products.");
              }

              const data = await response.json();

              if (!Array.isArray(data)) {
                throw new Error("Invalid product data.");
              }

              return data;
            }),

            fetch("/api/categories", {
              cache: "no-store"
            }).then(async (response) => {
              if (!response.ok) {
                throw new Error("Unable to load categories.");
              }

              const data = await response.json();

              if (!Array.isArray(data)) {
                throw new Error("Invalid category data.");
              }

              return data;
            })
          ]);

        if (cancelled) return;

        if (productsResult.status === "rejected") {
          throw productsResult.reason;
        }

        setProducts(
          productsResult.value.sort((a, b) => a.id - b.id)
        );

        if (categoriesResult.status === "rejected") {
          console.error(
            "Error loading categories:",
            categoriesResult.reason
          );
        } else {
          setCategories(
            categoriesResult.value
              .sort((a, b) => a.id - b.id)
              .map((category) => category.name)
              .filter(Boolean)
          );
        }

      } catch (error) {
        console.error("Error loading products:", error);

        if (!cancelled) {
          setErrorMessage(
            "Unable to load products. Please try again."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadData();

    return () => {
      cancelled = true;
    };
  }, []);

  // Filter products by category
  const filteredProducts =
    selectedCategory === "All"
      ? products
      : products.filter(
          (product) =>
            (product.category || "")
              .toLowerCase()
              .trim() ===
            selectedCategory.toLowerCase().trim()
        );

  // Open product details
  function openProductDetails(product) {
    navigate(`/product/${product.id}`);
  }

  return (
    <section className="products-page">
      <button
        type="button"
        className="products-back-btn"
        onClick={() => navigate("/")}
      >
        ← Back to Home
      </button>

      <div className="products-heading">
        <p>GANGA BAKERY</p>

        <h1>Our Products</h1>

        <div className="products-line">
          <span />
          <strong>✦</strong>
          <span />
        </div>

        <p className="products-description">
          Discover freshly baked favourites, made with care
          and crafted to make every moment special.
        </p>
      </div>

      <div className="products-categories">
        <button
          type="button"
          className={
            selectedCategory === "All" ? "active" : ""
          }
          onClick={() => setSelectedCategory("All")}
        >
          All
        </button>

        {categories.map((category) => (
          <button
            type="button"
            key={category}
            className={
              selectedCategory === category ? "active" : ""
            }
            onClick={() => setSelectedCategory(category)}
          >
            {category}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="products-empty">
          <h2>Loading products...</h2>
        </div>
      ) : errorMessage ? (
        <div className="products-empty">
          <h2>{errorMessage}</h2>

          <button
            type="button"
            onClick={() => window.location.reload()}
          >
            Try Again
          </button>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="products-empty">
          <h2>No products yet</h2>

          <p>
            Products added from the Admin panel will appear here.
          </p>
        </div>
      ) : (
        <div className="products-grid">
          {filteredProducts.map((product) => (
            <div
              className="products-card"
              key={product.id}
            >
              <div className="products-image">
                {product.image ? (
                  <img
                    src={getProductImageUrl(product.image)}
                    alt={product.name}
                    loading="lazy"
                  />
                ) : (
                  <div className="products-no-image">
                    No Image
                  </div>
                )}
              </div>

              <div className="products-info">
                <span className="products-category">
                  {product.category}
                </span>

                <h3
                  onClick={() => openProductDetails(product)}
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" ||
                      event.key === " "
                    ) {
                      event.preventDefault();
                      openProductDetails(product);
                    }
                  }}
                  role="link"
                  tabIndex={0}
                  style={{ cursor: "pointer" }}
                >
                  {product.name}
                </h3>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default Products;
