
import { Routes, Route, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";

import TopBar from "./components/TopBar/TopBar";
import Navbar from "./components/Navbar/Navbar";
import PremiumHero from "./components/PremiumHero/PremiumHero";
import BestSellers from "./components/BestSellers/BestSellers";
import Outlets from "./components/Outlets/Outlets";
import CustomerReviews from "./components/CustomerReviews/CustomerReviews";
import OrderCTA from "./components/OrderCTA/OrderCTA";
import Footer from "./components/Footer/Footer";

import AdminLogin from "./admin/AdminLogin/AdminLogin";
import AdminDashboard from "./admin/AdminDashboard/AdminDashboard";
import AdminProducts from "./admin/AdminProducts/AdminProducts";
import AdminCategories from "./admin/AdminCategories/AdminCategories";
import AdminOffers from "./admin/AdminOffers/AdminOffers";
import AdminOutlets from "./admin/AdminOutlets/AdminOutlets";
import AdminReviews from "./admin/AdminReviews/AdminReviews";

import OutletDetails from "./pages/OutletDetails/OutletDetails";
import CategoryPage from "./pages/CategoryPage/CategoryPage";
import ProductDetails from "./pages/ProductDetails/ProductDetails";
import Cart from "./pages/Cart/Cart";
import Products from "./pages/Products/Products";
import Offers from "./components/Offers/Offers";

function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [adminPage, setAdminPage] = useState("dashboard");

  const location = useLocation();

  const isAdminPage = location.pathname === "/admin";

  const isLoggedIn = session?.user?.role === "admin";

  // Restore MongoDB admin session
  useEffect(() => {
    if (!isAdminPage) return;

    let mounted = true;

    setAuthLoading(true);

    const restoreSession = async () => {
      try {
        const response = await fetch("/api/auth/session", {
          credentials: "same-origin",
          cache: "no-store",
        });

        const data = await response.json();

        if (mounted) {
          if (response.ok && data.success) {
            setSession({ user: data.user });
          } else {
            setSession(null);
          }
        }
      } catch (error) {
        console.error("Could not restore admin session:", error);

        if (mounted) {
          setSession(null);
        }
      } finally {
        if (mounted) {
          setAuthLoading(false);
        }
      }
    };

    restoreSession();

    return () => {
      mounted = false;
    };
  }, [isAdminPage]);

  // Handle successful admin login
  const handleLogin = (user) => {
    setSession({ user });
    setAdminPage("dashboard");
  };

  // Secure admin logout
  const handleLogout = async () => {
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        alert("Could not log out. Please try again.");
        return;
      }

      setSession(null);
      setAdminPage("dashboard");
    } catch (error) {
      console.error("Admin logout error:", error);
      alert("Could not log out. Please try again.");
    }
  };

  // Admin portal
  if (isAdminPage) {
    if (authLoading) {
      return <p>Checking admin session...</p>;
    }

    if (!isLoggedIn) {
      return <AdminLogin onLogin={handleLogin} />;
    }

    if (adminPage === "products") {
      return (
        <AdminProducts
          onBack={() => setAdminPage("dashboard")}
        />
      );
    }

    if (adminPage === "categories") {
      return (
        <AdminCategories
          onBack={() => setAdminPage("dashboard")}
        />
      );
    }

    if (adminPage === "offers") {
      return (
        <AdminOffers
          onBack={() => setAdminPage("dashboard")}
        />
      );
    }

    if (adminPage === "outlets") {
      return (
        <AdminOutlets
          onBack={() => setAdminPage("dashboard")}
        />
      );
    }

    if (adminPage === "reviews") {
      return (
        <AdminReviews
          onBack={() => setAdminPage("dashboard")}
        />
      );
    }

    return (
      <AdminDashboard
        onOpenProducts={() => setAdminPage("products")}
        onOpenCategories={() => setAdminPage("categories")}
        onOpenOffers={() => setAdminPage("offers")}
        onOpenOutlets={() => setAdminPage("outlets")}
        onOpenReviews={() => setAdminPage("reviews")}
        onLogout={handleLogout}
      />
    );
  }

  // Public website
  return (
    <Routes>
      <Route
        path="/"
        element={
          <>
            <TopBar />
            <Navbar />
            <PremiumHero />
            <Offers />
            <BestSellers />
            <Outlets />
            <CustomerReviews />
            <OrderCTA />
            <Footer />
          </>
        }
      />

      <Route path="/products" element={<Products />} />
      <Route path="/category/:category" element={<CategoryPage />} />
      <Route path="/outlets/:id" element={<OutletDetails />} />
      <Route path="/product/:id" element={<ProductDetails />} />
      <Route path="/cart" element={<Cart />} />
    </Routes>
  );
}

export default App;
