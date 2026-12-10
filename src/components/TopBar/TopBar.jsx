import "./TopBar.css";
import { FaInstagram } from "react-icons/fa";

function TopBar() {
  const instagramUrl = [
    "https:",
    "",
    "www.instagram.com",
    "gangabakeryandsweets",
    ""
  ].join("/");

  return (
    <div className="topbar">
      <div className="topbar-left">
        📍 9 Outlets Across Bangalore
      </div>

      <div className="topbar-center">
        Delivering Happiness Since 1988
      </div>

      <div className="topbar-right">
        <a
          href={instagramUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Instagram"
          style={{
            color: "white",
            display: "flex",
            alignItems: "center",
            gap: "6px",
            textDecoration: "none",
            fontSize: "16px"
          }}
        >
          <FaInstagram />
        </a>
      </div>
    </div>
  );
}

export default TopBar;
