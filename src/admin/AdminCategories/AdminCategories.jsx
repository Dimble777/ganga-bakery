
import { useEffect, useState } from "react";
import "./AdminCategories.css";

function AdminCategories({ onBack }) {
  const [categories, setCategories] = useState([]);
  const [newCategory, setNewCategory] = useState("");
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    loadCategories();
  }, []);

  

async function loadCategories() {
  setLoading(true);
  setErrorMessage("");

  try {
    const response = await fetch("/api/categories", {
      cache: "no-store"
    });

    const data = await response.json();

    if (!response.ok || !Array.isArray(data)) {
      throw new Error(data.message || "Could not load categories.");
    }

    setCategories(data);
  } catch (error) {
    setErrorMessage(error.message || "Could not load categories.");
  } finally {
    setLoading(false);
  }
}

async function handleAddCategory(event) {
  event.preventDefault();

  const name = newCategory.trim();

  if (!name || isSubmitting) return;

  if (categories.some(
    item => item.name.toLowerCase() === name.toLowerCase()
  )) {
    setErrorMessage("This category already exists.");
    return;
  }

  setIsSubmitting(true);
  setErrorMessage("");

  try {
    const response = await fetch("/api/categories", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ name })
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.message || "Could not add category.");
    }

    setCategories(current => [...current, data.category]);
    setNewCategory("");

  } catch (error) {
    setErrorMessage(error.message || "Could not add category.");
  } finally {
    setIsSubmitting(false);
  }
}

async function handleDeleteCategory(category) {
  const confirmed = window.confirm(
    "Are you sure you want to delete " + category.name +
    "? This does not delete products in that category."
  );

  if (!confirmed) return;

  setErrorMessage("");

  try {
    const response = await fetch(
      "/api/categories/" + category.id,
      {
        method: "DELETE",
        credentials: "same-origin"
      }
    );

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.message || "Could not delete category.");
    }

    setCategories(current =>
      current.filter(item => item.id !== category.id)
    );

  } catch (error) {
    setErrorMessage(error.message || "Could not delete category.");
  }
}

  return (
    <div className="admin-categories">
      <div className="admin-categories-header">
        <button type="button" onClick={onBack}>
          ← Back to Dashboard
        </button>

        <h2>Manage Categories</h2>
      </div>

      {errorMessage && (
        <p role="alert" className="category-error">
          {errorMessage}
        </p>
      )}

      <form onSubmit={handleAddCategory}>
        <input
          type="text"
          value={newCategory}
          onChange={(event) => setNewCategory(event.target.value)}
          placeholder="Enter category name"
          aria-label="Category name"
          disabled={isSubmitting || loading}
        />

        <button
          type="submit"
          disabled={isSubmitting || loading}
        >
          {isSubmitting ? "Adding..." : "Add Category"}
        </button>
      </form>

      <div className="category-list">
        <h3>Existing Categories</h3>

        {loading ? (
          <p>Loading categories...</p>
        ) : categories.length === 0 ? (
          <p>No categories found.</p>
        ) : (
          categories.map((category) => (
            <div className="category-item" key={category.id}>
              <span>{category.name}</span>

              <button
                type="button"
                onClick={() => handleDeleteCategory(category)}
              >
                Delete
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default AdminCategories;
