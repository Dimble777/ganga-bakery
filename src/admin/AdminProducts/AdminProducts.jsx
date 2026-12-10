
import { useEffect, useState } from "react";

import "./AdminProducts.css";



function AdminProducts({ onBack }) {
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState("");
  const [featured, setFeatured] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);


async function loadData() {
  setLoading(true);
  setErrorMessage("");

  try {
    const [productsResponse, categoriesResponse] =
      await Promise.all([
        fetch("/api/products", { cache: "no-store" }),
        fetch("/api/categories", { cache: "no-store" })
      ]);

    if (!productsResponse.ok || !categoriesResponse.ok) {
      throw new Error("Unable to load products or categories.");
    }

    const productsData = await productsResponse.json();
    const categoriesData = await categoriesResponse.json();

    if (!Array.isArray(productsData) ||
        !Array.isArray(categoriesData)) {
      throw new Error("Invalid data received from backend.");
    }

    setProducts(
      productsData.sort((a, b) => Number(a.id) - Number(b.id))
    );

    setCategories(
      categoriesData
        .map(item => item.name)
        .filter(Boolean)
    );

  } catch (error) {
    console.error("Unable to load admin products:", error);

    setErrorMessage(
      error.message || "Unable to load products from MongoDB."
    );
  } finally {
    setLoading(false);
  }
}

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!imageFile) {
      setImagePreview("");
      return;
    }

    const previewUrl = URL.createObjectURL(imageFile);
    setImagePreview(previewUrl);

    return () => URL.revokeObjectURL(previewUrl);
  }, [imageFile]);

  const handleImageChange = (event) => {
    const file = event.target.files?.[0];

    if (!file) {
      setImageFile(null);
      return;
    }

    if (!file.type.startsWith("image/")) {
      alert("Please select an image file.");
      event.target.value = "";
      setImageFile(null);
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      alert("Please choose an image smaller than 5 MB.");
      event.target.value = "";
      setImageFile(null);
      return;
    }

    setImageFile(file);
  };

  const resetForm = () => {
    setName("");
    setCategory("");
    setImageFile(null);
    setFeatured(false);

    const fileInput = document.getElementById("product-image-input");
    if (fileInput) fileInput.value = "";
  };


  const handleAddProduct = async (event) => {
    event.preventDefault();

    const trimmedName = name.trim();

    if (!trimmedName || !category) {
      setErrorMessage("Please enter product name and category.");
      return;
    }

    if (isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage("");

    let imageUrl = "";

    try {
      if (imageFile) {
        const formData = new FormData();
        formData.append("image", imageFile);

        const uploadResponse = await fetch("/api/images", {
          method: "POST",
          credentials: "same-origin",
          body: formData
        });

        const uploadData = await uploadResponse.json();

        if (!uploadResponse.ok || !uploadData.imageUrl) {
          throw new Error(
            uploadData.message || "Image upload failed."
          );
        }

        imageUrl = uploadData.imageUrl;
      }

      const response = await fetch("/api/products", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          name: trimmedName,
          category,
          image: imageUrl,
          featured
        })
      });

      const data = await response.json();

      if (!response.ok || !data.success || !data.product) {
        throw new Error(
          data.message || "Could not add product."
        );
      }

      setProducts((previous) => [
        ...previous,
        data.product
      ]);

      resetForm();

      alert("Product added successfully!");

    } catch (error) {
      console.error("Could not add product:", error);

      setErrorMessage(
        error.message || "Could not add product."
      );

    } finally {
      setIsSubmitting(false);
    }
  };


  const handleDelete = async (product) => {
    const confirmed = window.confirm(
      'Are you sure you want to delete "' + product.name + '"?'
    );

    if (!confirmed) return;

    setErrorMessage("");

    try {
      const response = await fetch(
        "/api/products/" + encodeURIComponent(product.id),
        {
          method: "DELETE",
          credentials: "same-origin"
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "Could not delete product."
        );
      }

      setProducts((current) =>
        current.filter(
          (item) => String(item.id) !== String(product.id)
        )
      );

      alert("Product deleted successfully.");

    } catch (error) {
      console.error("Unable to delete product:", error);

      setErrorMessage(
        error.message || "Could not delete the selected product."
      );
    }
  };

  return (
    <div className="admin-products">
      <header className="admin-products-header">
        <div>
          <h1>Ganga Bakery</h1>
          <p>Product Management</p>
        </div>

        <button
          type="button"
          className="admin-products-back"
          onClick={onBack}
        >
          ← Back to Dashboard
        </button>
      </header>

      <main className="admin-products-content">
        {errorMessage && (
          <div className="category-empty" role="alert">
            <p>{errorMessage}</p>
            <button type="button" onClick={loadData}>
              Reload Data
            </button>
          </div>
        )}

        <section className="add-product-section">
          <h2>Add New Product</h2>

          <form onSubmit={handleAddProduct}>
            <div className="product-input">
              <label htmlFor="product-name">Product Name</label>
              <input
                id="product-name"
                type="text"
                placeholder="Example: Black Forest Cake"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
              />
            </div>

            <div className="product-input">
              <label htmlFor="product-category">Category</label>
              <select
                id="product-category"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                required
              >
                <option value="">Select Category</option>
                {categories.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>

              {categories.length === 0 && (
                <small>
                  No categories loaded. Check Manage Categories and
                  the MongoDB categories collection.
                </small>
              )}
            </div>

            <div className="product-input">
              <label htmlFor="product-image-input">Product Image</label>
              <input
                id="product-image-input"
                type="file"
                accept="image/*"
                onChange={handleImageChange}
              />

              {imagePreview && (
                <img
                  src={imagePreview}
                  alt="Product preview"
                  className="product-image-preview"
                />
              )}
            </div>

            <div className="product-input">
              <label>
                <input
                  type="checkbox"
                  checked={featured}
                  onChange={(event) => setFeatured(event.target.checked)}
                />
                {" "}Show in Best Sellers
              </label>
            </div>

            <button
              type="submit"
              className="add-product-button"
              disabled={isSubmitting || categories.length === 0}
            >
              {isSubmitting ? "Saving..." : "Add Product"}
            </button>
          </form>
        </section>

        <section className="product-list-section">
          <h2>Products ({products.length})</h2>

          {loading ? (
            <p>Loading products...</p>
          ) : products.length === 0 ? (
            <p>No products found.</p>
          ) : (
            <div className="product-table">
              <div className="product-table-header">
                <span>Image</span>
                <span>Product</span>
                <span>Category</span>
                <span>Featured</span>
                <span>Action</span>
              </div>

              {products.map((product) => (
                <div
                  className="product-table-row"
                  key={product.id}
                >
                  <span>
                    {product.image ? (
                      <img
                        src={product.image}
                        alt={product.name}
                        className="product-list-image"
                      />
                    ) : (
                      <span className="no-image">No Image</span>
                    )}
                  </span>

                  <span>
                    <strong>{product.name}</strong>
                  </span>

                  <span>{product.category}</span>
                  <span>{product.featured ? "⭐ Yes" : "No"}</span>

                  <button
                    type="button"
                    className="delete-product-button"
                    onClick={() => handleDelete(product)}
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

export default AdminProducts;
