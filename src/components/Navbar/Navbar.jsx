
import "./Navbar.css";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FaInstagram } from "react-icons/fa";
import gangaLogo from "../../assets/logo/ganga-logo.svg";

function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);

  const [categories, setCategories] = useState([
    "Cakes",
    "Theme Cake",
    "Wedding Cake",
    "Special Moments",
    "Pastries",
    "Bread",
    "Biscuits & Cookies",
    "Savory",
    "Desserts",
    "Snacks",
  ]);

  const navigate = useNavigate();

  useEffect(() => {
    let isMounted = true;


async function loadCategories() {
  try {
    const response = await fetch("/api/categories", {
      cache: "no-store"
    });

    const data = await response.json();

    if (!response.ok || !Array.isArray(data)) {
      throw new Error("Could not load categories.");
    }

    if (isMounted) {
      setCategories(
        data
          .map(category => category.name)
          .filter(Boolean)
      );
    }
  } catch (error) {
    console.error("Error loading navbar categories:", error);
  }
}

    loadCategories();

    return () => {
      isMounted = false;
    };
  }, []);

  const navLinks = ["Home", ...categories];

  const handleNavigation = (item) => {
    setMenuOpen(false);

    if (item === "Home") {
      navigate("/");
      return;
    }

    const slug = item
      .toLowerCase()
      .trim()
      .replace(/&/g, "and")
      .replace(/\s+/g, "-");

    navigate(`/category/${slug}`);
  };

  const handleOrderNow = () => {
    window.location.href =
      "https://gangabakers.in/online-order";
  };

  return (
    <nav className="navbar">
      <button
        className="mobile-menu-btn"
        onClick={() => setMenuOpen(!menuOpen)}
        aria-label="Toggle navigation menu"
      >
        {menuOpen ? "✕" : "☰"}
      </button>

      <div
        className="mobile-navbar-logo"
        onClick={() => navigate("/")}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            navigate("/");
          }
        }}
      >
        <img src={gangaLogo} alt="Ganga Bakery" />
      </div>

      <ul
        className={`nav-links ${menuOpen ? "mobile-open" : ""}`}
      >
        {navLinks.map((item) => (
          <li
            key={item}
            onClick={() => handleNavigation(item)}
          >
            {item}
          </li>
        ))}
      </ul>

      <div className="mobile-actions">
        <div className="mobile-icons">
          <a
            className="mobile-icon-btn"
            href="https://www.instagram.com/gangabakeryandsweets/"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Instagram"
            style={{ textDecoration: "none", color: "inherit" }}
          >
            <FaInstagram />
          </a>
        </div>

        <button
          className="navbar-order-btn"
          onClick={handleOrderNow}
        >
          Order Now
        </button>
      </div>
    </nav>
  );
}

export default Navbar;
