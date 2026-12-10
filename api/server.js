import path from "node:path";
import { fileURLToPath } from "node:url";


import multer from "multer";
import { ObjectId } from "mongodb";
import { getImageBucket } from "./imageStorage.js";


import express from "express";
import helmet from "helmet";
import bcrypt from "bcryptjs";
import session from "express-session";
import * as MongoStoreModule from "connect-mongo";
import rateLimit from "express-rate-limit";
import { getMongoClient } from "./mongodb.js";

const MongoStore =
  MongoStoreModule.MongoStore ?? MongoStoreModule.default;

const app = express();

app.disable("x-powered-by");

// Security headers
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: {
      policy: "same-origin",
    },
    strictTransportSecurity:
      process.env.NODE_ENV === "production"
        ? undefined
        : false,
  })
);

const PORT = process.env.PORT || 3001;
const HOST = process.env.NODE_ENV === "production"
  ? "0.0.0.0"
  : "127.0.0.1";

const __dirname = path.dirname(fileURLToPath(import.meta.url));


// Environment validation
if (!process.env.SESSION_SECRET || !process.env.MONGODB_URI) {
  throw new Error("Missing required environment variables");
}


// CSRF protection for admin operations
const allowedOrigins = new Set(
  (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map(origin => origin.trim())
    .filter(Boolean)
);

if (process.env.NODE_ENV !== "production") {
  allowedOrigins.add("http://localhost:5173");
  allowedOrigins.add("http://127.0.0.1:5173");
}

app.use("/api", (req, res, next) => {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    return next();
  }

  // Public customer review submission
  if (req.path === "/reviews" && req.method === "POST") {
    return next();
  }

  const origin = req.get("origin");

  if (!origin || !allowedOrigins.has(origin)) {
    return res.status(403).json({
      success: false,
      message: "Request origin not allowed",
    });
  }

  next();
});

app.use(express.json({ limit: "100kb" }));

// Secure session management
app.use(
  session({
    name: "ganga_admin_session",
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,

    store: MongoStore.create({
      mongoUrl: process.env.MONGODB_URI,
      dbName: "ganga_bakery",
      collectionName: "admin_sessions",
      ttl: 60 * 60 * 8,
    }),

    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      maxAge: 1000 * 60 * 60 * 8,
    },
  })
);

// Limit repeated login attempts
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    success: false,
    message: "Too many login attempts. Try again later.",
  },
});

// Health check
app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "Ganga Bakery backend is running",
  });
});

// Admin authentication middleware
async function requireAdmin(req, res, next) {
  try {
    if (!req.session?.admin?.id) {
      return res.status(401).json({
        success: false,
        message: "Admin login required",
      });
    }

    const client = await getMongoClient();

    const admin = await client
      .db("ganga_bakery")
      .collection("admin_users")
      .findOne({
        email: req.session.admin.email,
        role: "admin",
        active: true,
      });

    if (!admin || admin._id.toString() !== req.session.admin.id) {
      return res.status(401).json({
        success: false,
        message: "Invalid admin session",
      });
    }

    next();
  } catch (error) {
    console.error("Session verification error:", error.name);

    res.status(500).json({
      success: false,
      message: "Could not verify admin session",
    });
  }
}

// Admin login
app.post("/api/auth/login", loginLimiter, async (req, res) => {
  try {
    const { email, password } = req.body ?? {};

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password ||
      Buffer.byteLength(password) > 72
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid email and password are required",
      });
    }

    const client = await getMongoClient();

    const admin = await client
      .db("ganga_bakery")
      .collection("admin_users")
      .findOne({
        email: email.trim().toLowerCase(),
        role: "admin",
        active: true,
      });

    if (
      !admin ||
      !(await bcrypt.compare(password, admin.passwordHash))
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    // Prevent session fixation
    await new Promise((resolve, reject) => {
      req.session.regenerate((error) => {
        if (error) reject(error);
        else resolve();
      });
    });

    req.session.admin = {
      id: admin._id.toString(),
      email: admin.email,
      role: admin.role,
    };

    await new Promise((resolve, reject) => {
      req.session.save((error) => {
        if (error) reject(error);
        else resolve();
      });
    });

    res.set("Cache-Control", "no-store");

    res.json({
      success: true,
      message: "Login successful",
      user: req.session.admin,
    });
  } catch (error) {
    console.error("Admin login error:", error.name);

    res.status(500).json({
      success: false,
      message: "Unable to log in",
    });
  }
});

// Verify admin session
app.get("/api/auth/session", requireAdmin, (req, res) => {
  res.set("Cache-Control", "no-store");

  res.json({
    success: true,
    user: req.session.admin,
  });
});

// Admin logout
app.post("/api/auth/logout", (req, res) => {
  req.session.destroy((error) => {
    if (error) {
      return res.status(500).json({
        success: false,
        message: "Could not log out",
      });
    }

    res.clearCookie("ganga_admin_session", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
    });

    res.json({
      success: true,
      message: "Logged out successfully",
    });
  });
});

// Get all products from MongoDB
app.get("/api/products", async (req, res) => {
  try {
    const client = await getMongoClient();

    const products = await client
      .db("ganga_bakery")
      .collection("products")
      .find({})
      .sort({ id: 1 })
      .toArray();

    res.json(products);
  } catch (error) {
    console.error("Could not load products:", error.name);

    res.status(500).json({
      success: false,
      message: "Could not load products",
    });
  }
});


// Configure image uploads
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
    fields: 0,
  },
});

const uploadLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
});

// Upload image to MongoDB
app.post(
  "/api/images",
  requireAdmin,
  uploadLimiter,
  upload.single("image"),
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: "Please select an image",
        });
      }

      const buffer = req.file.buffer;
      let contentType;

      if (
        buffer.length >= 3 &&
        buffer[0] === 255 &&
        buffer[1] === 216 &&
        buffer[2] === 255
      ) {
        contentType = "image/jpeg";
      } else if (
        buffer.subarray(0, 8).equals(
          Buffer.from([137,80,78,71,13,10,26,10])
        )
      ) {
        contentType = "image/png";
      } else if (
        buffer.length >= 12 &&
        buffer.toString("ascii", 0, 4) === "RIFF" &&
        buffer.toString("ascii", 8, 12) === "WEBP"
      ) {
        contentType = "image/webp";
      } else {
        return res.status(400).json({
          success: false,
          message: "Only JPEG, PNG and WebP are allowed",
        });
      }

      const bucket = await getImageBucket();

      const stream = bucket.openUploadStream(
        new ObjectId().toString(),
        {
          metadata: {
            contentType,
            uploadedAt: new Date(),
            uploadedBy: req.session.admin.id,
          },
        }
      );

      await new Promise((resolve, reject) => {
        stream.once("finish", resolve);
        stream.once("error", reject);
        stream.end(buffer);
      });

      res.status(201).json({
        success: true,
        message: "Image uploaded successfully",
        imageId: stream.id.toString(),
        imageUrl: "/api/images/" + stream.id,
      });

    } catch (error) {
      console.error("Image upload error:", error.name);

      res.status(500).json({
        success: false,
        message: "Could not upload image",
      });
    }
  }
);


// Retrieve images from MongoDB GridFS
app.get("/api/images/:id", async (req, res) => {
  try {
    const { id } = req.params;

    if (!/^[a-fA-F0-9]{24}$/.test(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid image ID",
      });
    }

    const imageId = new ObjectId(id);
    const bucket = await getImageBucket();

    const file = await bucket.find({
      _id: imageId,
    }).next();

    if (!file) {
      return res.status(404).json({
        success: false,
        message: "Image not found",
      });
    }

    const contentType = file.metadata?.contentType;

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/avif",
    ];

    if (!allowedTypes.includes(contentType)) {
      return res.status(415).json({
        success: false,
        message: "Unsupported image format",
      });
    }

    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Length", file.length);
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.setHeader("X-Content-Type-Options", "nosniff");

    const stream = bucket.openDownloadStream(imageId);

    stream.on("error", (error) => {
      console.error("Image stream error:", error.name);

      if (!res.headersSent) {
        res.removeHeader("Content-Length");
        res.removeHeader("Content-Type");
        res.removeHeader("Cache-Control");
        res.status(500).json({
          success: false,
          message: "Could not retrieve image",
        });
      } else {
        res.destroy();
      }
    });

    res.on("close", () => stream.destroy());

    stream.pipe(res);

  } catch (error) {
    console.error("Image retrieval error:", error.name);

    res.status(500).json({
      success: false,
      message: "Could not retrieve image",
    });
  }
});

// Handle upload errors
app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    return res.status(400).json({
      success: false,
      message: error.code === "LIMIT_FILE_SIZE"
        ? "Image must be smaller than 5 MB"
        : "Invalid image upload",
    });
  }

  next(error);
});


// Get all categories from MongoDB
app.get("/api/categories", async (req, res) => {
  try {
    const client = await getMongoClient();

    const categories = await client
      .db("ganga_bakery")
      .collection("categories")
      .find({}, {
        projection: {
          _id: 0,
          id: 1,
          name: 1
        }
      })
      .sort({ id: 1 })
      .toArray();

    res.json(categories);
  } catch (error) {
    console.error("Could not load categories:", error);

    res.status(500).json({
      success: false,
      message: "Could not load categories."
    });
  }
});


// Add a new category
app.post("/api/categories", requireAdmin, async (req, res) => {
  try {
    const name = typeof req.body?.name === "string"
      ? req.body.name.trim()
      : "";

    if (!name || name.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid category name."
      });
    }

    const client = await getMongoClient();
    const db = client.db("ganga_bakery");
    const categories = db.collection("categories");
    const counters = db.collection("counters");

    const collation = {
      locale: "en",
      strength: 2
    };

    await categories.createIndex(
      { name: 1 },
      { unique: true, collation }
    );

    await categories.createIndex(
      { id: 1 },
      { unique: true }
    );

    const existing = await categories.findOne(
      { name },
      { collation }
    );

    if (existing) {
      return res.status(409).json({
        success: false,
        message: "This category already exists."
      });
    }

    const lastCategory = await categories
      .find({})
      .sort({ id: -1 })
      .limit(1)
      .next();

    await counters.updateOne(
      { _id: "categories" },
      { $max: { seq: lastCategory?.id || 0 } },
      { upsert: true }
    );

    const counter = await counters.findOneAndUpdate(
      { _id: "categories" },
      { $inc: { seq: 1 } },
      { returnDocument: "after" }
    );

    const category = {
      id: counter.seq,
      name
    };

    await categories.insertOne({ ...category });

    res.status(201).json({
      success: true,
      category
    });

  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Category already exists or ID conflict."
      });
    }

    console.error("Could not add category:", error);

    res.status(500).json({
      success: false,
      message: "Could not add category."
    });
  }
});


// Delete a category
app.delete("/api/categories/:id", requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid category ID."
      });
    }

    const client = await getMongoClient();
    const db = client.db("ganga_bakery");

    const result = await db
      .collection("categories")
      .deleteOne({ id });

    if (result.deletedCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Category not found."
      });
    }

    res.json({
      success: true,
      message: "Category deleted successfully."
    });

  } catch (error) {
    console.error("Could not delete category:", error);

    res.status(500).json({
      success: false,
      message: "Could not delete category."
    });
  }
});


app.post("/api/products", requireAdmin, async (req, res) => {
  try {
    const { name, category, image, featured } = req.body || {};

    if (
      typeof name !== "string" ||
      !name.trim() ||
      name.trim().length > 150 ||
      typeof category !== "string" ||
      !category.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid product name and category are required."
      });
    }

    const client = await getMongoClient();
    const db = client.db("ganga_bakery");
    const products = db.collection("products");

    const validCategory = await db.collection("categories")
      .findOne({ name: category.trim() });

    if (!validCategory) {
      return res.status(400).json({
        success: false,
        message: "Category does not exist."
      });
    }

    let imageUrl = "";

    if (image !== undefined && image !== "") {
      if (
        typeof image !== "string" ||
        !/^\/api\/images\/[a-fA-F0-9]{24}$/.test(image)
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid image URL."
        });
      }

      const imageId = image.split("/").pop();

      const storedImage = await db.collection("images.files")
        .findOne({
          _id: new ObjectId(imageId),
          "metadata.uploadedBy": req.session.admin.id
        });

      if (!storedImage) {
        return res.status(400).json({
          success: false,
          message: "Uploaded image not found."
        });
      }

      imageUrl = image;
    }

    await products.createIndex({ id: 1 }, { unique: true });

    const lastProduct = await products
      .find({})
      .sort({ id: -1 })
      .limit(1)
      .next();

    const counters = db.collection("counters");

    await counters.updateOne(
      { _id: "products" },
      { $max: { seq: lastProduct?.id || 0 } },
      { upsert: true }
    );

    const counter = await counters.findOneAndUpdate(
      { _id: "products" },
      { $inc: { seq: 1 } },
      { returnDocument: "after" }
    );

    const product = {
      id: counter.seq,
      name: name.trim(),
      category: category.trim(),
      price: 0,
      description: "",
      image: imageUrl,
      featured: featured === true,
      created_at: new Date().toISOString()
    };

    await products.insertOne(product);

    return res.status(201).json({
      success: true,
      product
    });

  } catch (error) {
    console.error("Could not create product:", error);

    return res.status(500).json({
      success: false,
      message: "Could not create product."
    });
  }
});


app.delete("/api/products/:id", requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid product ID."
      });
    }

    const client = await getMongoClient();
    const db = client.db("ganga_bakery");
    const products = db.collection("products");

    const result = await products.deleteOne({ id });

    if (result.deletedCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Product not found."
      });
    }

    return res.json({
      success: true,
      message: "Product deleted successfully."
    });

  } catch (error) {
    console.error("Could not delete product:", error);

    return res.status(500).json({
      success: false,
      message: "Could not delete product."
    });
  }
});


app.get("/api/admin/offers", requireAdmin, async (req, res) => {
  try {
    const client = await getMongoClient();
    const db = client.db("ganga_bakery");

    const offers = await db.collection("offers")
      .find({}, { projection: { _id: 0 } })
      .sort({ id: -1 })
      .toArray();

    res.set("Cache-Control", "no-store");

    return res.json({
      success: true,
      offers
    });

  } catch (error) {
    console.error("Could not load offers:", error);

    return res.status(500).json({
      success: false,
      message: "Could not load offers."
    });
  }
});


app.post("/api/admin/offers", requireAdmin, async (req, res) => {
  try {
    const {
      title,
      description,
      discount,
      startDate,
      endDate,
      active,
      image
    } = req.body || {};

    if (
      typeof title !== "string" ||
      !title.trim() ||
      title.trim().length > 150 ||
      typeof description !== "string" ||
      !description.trim() ||
      description.trim().length > 2000 ||
      typeof discount !== "string" ||
      !discount.trim() ||
      discount.trim().length > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid offer details."
      });
    }

    const validDate = (value) => {
      if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value)
      ) return false;

      const date = new Date(value);

      return !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value;
    };

    if (
      !validDate(startDate) ||
      !validDate(endDate) ||
      endDate < startDate
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid offer dates."
      });
    }

    if (typeof active !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "Invalid active status."
      });
    }

    const client = await getMongoClient();
    const db = client.db("ganga_bakery");
    const offers = db.collection("offers");

    let imageUrl = "";

    if (image !== undefined && image !== "") {
      if (
        typeof image !== "string" ||
        !/^\/api\/images\/[a-fA-F0-9]{24}$/.test(image)
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid offer image."
        });
      }

      const imageId = image.split("/").pop();

      const storedImage = await db.collection("images.files")
        .findOne({
          _id: new ObjectId(imageId),
          "metadata.uploadedBy": req.session.admin.id
        });

      if (!storedImage) {
        return res.status(400).json({
          success: false,
          message: "Uploaded image not found."
        });
      }

      imageUrl = image;
    }

    await offers.createIndex({ id: 1 }, { unique: true });

    const lastOffer = await offers.findOne(
      {},
      { sort: { id: -1 } }
    );

    await db.collection("counters").updateOne(
      { _id: "offers" },
      { $max: { seq: lastOffer?.id || 0 } },
      { upsert: true }
    );

    const counter = await db.collection("counters")
      .findOneAndUpdate(
        { _id: "offers" },
        { $inc: { seq: 1 } },
        { returnDocument: "after" }
      );

    const offer = {
      id: counter.seq,
      created_at: new Date().toISOString(),
      title: title.trim(),
      description: description.trim(),
      discount: discount.trim(),
      image: imageUrl,
      startDate,
      endDate,
      active
    };

    await offers.insertOne(offer);

    return res.status(201).json({
      success: true,
      message: "Offer added successfully.",
      offer
    });

  } catch (error) {
    console.error("Could not create offer:", error);

    return res.status(500).json({
      success: false,
      message: "Could not create offer."
    });
  }
});


app.patch("/api/admin/offers/:id/active", requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { active } = req.body || {};

    if (!Number.isSafeInteger(id) || id <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid offer ID."
      });
    }

    if (typeof active !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "Invalid active status."
      });
    }

    const client = await getMongoClient();
    const db = client.db("ganga_bakery");

    const result = await db.collection("offers").updateOne(
      { id },
      { $set: { active } }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Offer not found."
      });
    }

    return res.json({
      success: true,
      message: active
        ? "Offer activated successfully."
        : "Offer deactivated successfully.",
      id,
      active
    });

  } catch (error) {
    console.error("Could not update offer:", error);

    return res.status(500).json({
      success: false,
      message: "Could not update offer."
    });
  }
});


app.delete("/api/admin/offers/:id", requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid offer ID."
      });
    }

    const client = await getMongoClient();
    const db = client.db("ganga_bakery");

    const result = await db.collection("offers").deleteOne({ id });

    if (result.deletedCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Offer not found."
      });
    }

    return res.json({
      success: true,
      message: "Offer deleted successfully."
    });

  } catch (error) {
    console.error("Could not delete offer:", error);

    return res.status(500).json({
      success: false,
      message: "Could not delete offer."
    });
  }
});


app.get("/api/admin/outlets", requireAdmin, async (req, res) => {
  try {
    const client = await getMongoClient();
    const db = client.db("ganga_bakery");

    const outlets = await db.collection("outlets")
      .find({}, { projection: { _id: 0 } })
      .sort({ id: 1 })
      .toArray();

    res.set("Cache-Control", "no-store");

    return res.json({
      success: true,
      outlets
    });

  } catch (error) {
    console.error("Could not load outlets:", error);

    return res.status(500).json({
      success: false,
      message: "Could not load outlets."
    });
  }
});


app.post("/api/admin/outlets", requireAdmin, async (req, res) => {
  try {
    const {
      name,
      address,
      phone,
      hours = "",
      image = "",
      mapLink = "",
      whatsapp = ""
    } = req.body || {};

    const fields = {
      name,
      address,
      phone,
      hours,
      image,
      mapLink,
      whatsapp
    };

    if (Object.values(fields).some(
      value => typeof value !== "string"
    )) {
      return res.status(400).json({
        success: false,
        message: "Invalid outlet data."
      });
    }

    if (
      !name.trim() ||
      !address.trim() ||
      !phone.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Name, address and phone are required."
      });
    }

    if (
      name.length > 150 ||
      address.length > 2000 ||
      phone.length > 50 ||
      hours.length > 150 ||
      mapLink.length > 2000 ||
      whatsapp.length > 2000
    ) {
      return res.status(400).json({
        success: false,
        message: "Outlet details are too long."
      });
    }

    const validLink = value => {
      if (!value.trim()) return true;
      try {
        return ["http:", "https:"].includes(
          new URL(value.trim()).protocol
        );
      } catch {
        return false;
      }
    };

    if (
      !validLink(mapLink) ||
      (!validLink(whatsapp) &&
       !/^[+0-9 ()-]+$/.test(whatsapp))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid Maps or WhatsApp link."
      });
    }

    const client = await getMongoClient();
    const db = client.db("ganga_bakery");
    const outlets = db.collection("outlets");

    const normalize = value =>
      String(value || "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");

    const existing = await outlets.find(
      {},
      { projection: { name: 1 } }
    ).toArray();

    const normalizedName = normalize(name);

    if (!normalizedName) {
      return res.status(400).json({
        success: false,
        message: "Invalid outlet name."
      });
    }

    if (existing.some(
      outlet => normalize(outlet.name) === normalizedName
    )) {
      return res.status(409).json({
        success: false,
        message: "Outlet already exists."
      });
    }

    if (image) {
      if (!/^[/]api[/]images[/][a-fA-F0-9]{24}$/.test(image)) {
        return res.status(400).json({
          success: false,
          message: "Invalid image URL."
        });
      }

      const imageId = image.split("/").pop();

      const storedImage = await db.collection("images.files")
        .findOne({
          _id: new ObjectId(imageId),
          "metadata.uploadedBy": req.session.admin.id
        });

      if (!storedImage) {
        return res.status(400).json({
          success: false,
          message: "Uploaded image not found."
        });
      }
    }

    await outlets.createIndex(
      { id: 1 },
      { unique: true }
    );

    await outlets.createIndex(
      { normalizedName: 1 },
      { unique: true, sparse: true }
    );

    const lastOutlet = await outlets.findOne(
      {},
      { sort: { id: -1 } }
    );

    const counters = db.collection("counters");

    await counters.updateOne(
      { _id: "outlets" },
      { $max: { seq: lastOutlet?.id || 0 } },
      { upsert: true }
    );

    const counter = await counters.findOneAndUpdate(
      { _id: "outlets" },
      { $inc: { seq: 1 } },
      { returnDocument: "after" }
    );

    const outlet = {
      id: counter.seq,
      created_at: new Date().toISOString(),
      name: name.trim(),
      normalizedName,
      address: address.trim(),
      phone: phone.trim(),
      hours: hours.trim(),
      image: image || "",
      mapLink: mapLink.trim(),
      whatsapp: whatsapp.trim(),
      images: [],
      active: true
    };

    await outlets.insertOne(outlet);

    return res.status(201).json({
      success: true,
      message: "Outlet added successfully.",
      outlet
    });

  } catch (error) {
    console.error("Could not add outlet:", error);

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Outlet already exists."
      });
    }

    return res.status(500).json({
      success: false,
      message: "Could not add outlet."
    });
  }
});


app.put("/api/admin/outlets/:id", requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid outlet ID."
      });
    }

    const client = await getMongoClient();
    const db = client.db("ganga_bakery");
    const outlets = db.collection("outlets");

    const existing = await outlets.findOne({ id });

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Outlet not found."
      });
    }

    const {
      name,
      address,
      phone,
      hours = "",
      image = existing.image || "",
      mapLink = "",
      whatsapp = ""
    } = req.body || {};

    const fields = {
      name,
      address,
      phone,
      hours,
      image,
      mapLink,
      whatsapp
    };

    if (Object.values(fields).some(
      value => typeof value !== "string"
    )) {
      return res.status(400).json({
        success: false,
        message: "Invalid outlet data."
      });
    }

    if (
      !name.trim() ||
      !address.trim() ||
      !phone.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Name, address and phone are required."
      });
    }

    if (
      name.length > 150 ||
      address.length > 2000 ||
      phone.length > 50 ||
      hours.length > 150 ||
      mapLink.length > 2000 ||
      whatsapp.length > 2000
    ) {
      return res.status(400).json({
        success: false,
        message: "Outlet details are too long."
      });
    }

    const validLink = value => {
      if (!value.trim()) return true;

      try {
        return ["http:", "https:"].includes(
          new URL(value.trim()).protocol
        );
      } catch {
        return false;
      }
    };

    if (
      (mapLink !== existing.mapLink &&
       !validLink(mapLink)) ||
      (whatsapp !== existing.whatsapp &&
       !validLink(whatsapp) &&
       !/^[+0-9 ()-]+$/.test(whatsapp))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid Maps or WhatsApp link."
      });
    }

    const normalize = value =>
      String(value || "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");

    const normalizedName = normalize(name);

    if (!normalizedName) {
      return res.status(400).json({
        success: false,
        message: "Invalid outlet name."
      });
    }

    const otherOutlets = await outlets.find(
      { id: { $ne: id } },
      { projection: { name: 1 } }
    ).toArray();

    if (otherOutlets.some(
      outlet => normalize(outlet.name) === normalizedName
    )) {
      return res.status(409).json({
        success: false,
        message: "Outlet already exists."
      });
    }

    if (image && image !== existing.image) {
      if (!/^[/]api[/]images[/][a-fA-F0-9]{24}$/.test(image)) {
        return res.status(400).json({
          success: false,
          message: "Invalid image URL."
        });
      }

      const imageId = image.split("/").pop();

      const storedImage = await db.collection("images.files")
        .findOne({
          _id: new ObjectId(imageId),
          "metadata.uploadedBy": req.session.admin.id
        });

      if (!storedImage) {
        return res.status(400).json({
          success: false,
          message: "Uploaded image not found."
        });
      }
    }

    const updatedData = {
      name: name.trim(),
      normalizedName,
      address: address.trim(),
      phone: phone.trim(),
      hours: hours.trim(),
      image,
      mapLink: mapLink.trim(),
      whatsapp: whatsapp.trim()
    };

    const updated = await outlets.findOneAndUpdate(
      { id },
      { $set: updatedData },
      {
        returnDocument: "after",
        projection: { _id: 0 }
      }
    );

    if (!updated) {
      return res.status(404).json({
        success: false,
        message: "Outlet not found."
      });
    }

    return res.json({
      success: true,
      message: "Outlet updated successfully.",
      outlet: updated
    });

  } catch (error) {
    console.error("Could not update outlet:", error);

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Outlet already exists."
      });
    }

    return res.status(500).json({
      success: false,
      message: "Could not update outlet."
    });
  }
});


app.delete("/api/admin/outlets/:id", requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid outlet ID."
      });
    }

    const client = await getMongoClient();
    const db = client.db("ganga_bakery");

    const result = await db.collection("outlets")
      .deleteOne({ id });

    if (result.deletedCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Outlet not found."
      });
    }

    return res.json({
      success: true,
      message: "Outlet deleted successfully."
    });

  } catch (error) {
    console.error("Could not delete outlet:", error);

    return res.status(500).json({
      success: false,
      message: "Could not delete outlet."
    });
  }
});


app.get("/api/offers", async (req, res) => {
  try {
    const client = await getMongoClient();
    const db = client.db("ganga_bakery");

    const offers = await db
      .collection("offers")
      .find(
        { active: true },
        {
          projection: {
            _id: 0,
            id: 1,
            title: 1,
            description: 1,
            discount: 1,
            image: 1,
            startDate: 1,
            endDate: 1,
            active: 1,
            created_at: 1
          }
        }
      )
      .sort({ created_at: -1 })
      .toArray();

    res.set("Cache-Control", "no-store");
    res.json(offers);

  } catch (error) {
    console.error("Error loading public offers:", error);
    res.status(500).json({
      message: "Could not load offers."
    });
  }
});


app.get("/api/outlets", async (req, res) => {
  try {
    const client = await getMongoClient();
    const db = client.db("ganga_bakery");

    const outlets = await db
      .collection("outlets")
      .find(
        { active: true },
        {
          projection: {
            _id: 0,
            id: 1,
            name: 1,
            address: 1,
            phone: 1,
            hours: 1,
            image: 1,
            images: 1,
            mapLink: 1,
            whatsapp: 1,
            active: 1
          }
        }
      )
      .sort({ id: 1 })
      .toArray();

    res.set("Cache-Control", "no-store");
    res.json(outlets);

  } catch (error) {
    console.error("Error loading public outlets:", error);
    res.status(500).json({
      message: "Could not load outlets."
    });
  }
});


app.get("/api/outlets/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "Invalid outlet ID."
      });
    }

    const client = await getMongoClient();
    const db = client.db("ganga_bakery");

    const outlet = await db
      .collection("outlets")
      .findOne(
        { id: id, active: true },
        {
          projection: {
            _id: 0,
            id: 1,
            name: 1,
            address: 1,
            phone: 1,
            hours: 1,
            image: 1,
            images: 1,
            mapLink: 1,
            whatsapp: 1,
            active: 1
          }
        }
      );

    if (!outlet) {
      return res.status(404).json({
        message: "Outlet not found."
      });
    }

    res.set("Cache-Control", "no-store");
    res.json(outlet);

  } catch (error) {
    console.error("Error loading outlet:", error);

    res.status(500).json({
      message: "Could not load outlet details."
    });
  }
});


app.get("/api/admin/reviews", requireAdmin, async (req, res) => {
  try {
    const client = await getMongoClient();
    const db = client.db("ganga_bakery");

    const reviews = await db
      .collection("reviews")
      .find({}, { projection: { _id: 0 } })
      .sort({ created_at: -1 })
      .toArray();

    res.set("Cache-Control", "no-store");

    res.json({
      success: true,
      reviews
    });

  } catch (error) {
    console.error("Error loading admin reviews:", error);

    res.status(500).json({
      success: false,
      message: "Could not load reviews."
    });
  }
});


app.patch("/api/admin/reviews/:id/status", requireAdmin, async (req, res) => {
  try {
    const id = req.params.id;
    const { status } = req.body || {};

    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid review ID."
      });
    }

    if (!["approved", "rejected"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid review status."
      });
    }

    const client = await getMongoClient();
    const db = client.db("ganga_bakery");

    const review = await db
      .collection("reviews")
      .findOneAndUpdate(
        { id },
        { $set: { status } },
        {
          returnDocument: "after",
          projection: { _id: 0 }
        }
      );

    if (!review) {
      return res.status(404).json({
        success: false,
        message: "Review not found."
      });
    }

    res.json({
      success: true,
      message: "Review status updated successfully.",
      review
    });

  } catch (error) {
    console.error("Error updating review:", error);

    res.status(500).json({
      success: false,
      message: "Could not update review status."
    });
  }
});


// Public customer reviews
app.get("/api/reviews", async (req, res) => {
  try {
    const client = await getMongoClient();

    const reviews = await client
      .db("ganga_bakery")
      .collection("reviews")
      .find(
        { status: "approved" },
        {
          projection: {
            _id: 0,
            id: 1,
            name: 1,
            location: 1,
            rating: 1,
            review: 1
          }
        }
      )
      .sort({ created_at: -1 })
      .toArray();

    res.set("Cache-Control", "no-store");
    res.json(reviews);

  } catch (error) {
    console.error("Public reviews error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to load customer reviews."
    });
  }
});

// Limit repeated review submissions
const reviewSubmissionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many review submissions. Please try again later."
  }
});

// Submit customer review
app.post("/api/reviews", reviewSubmissionLimiter, async (req, res) => {
  try {
    const {
      name,
      location = "",
      rating,
      review
    } = req.body || {};

    if (
      typeof name !== "string" ||
      name.trim().length < 2 ||
      name.trim().length > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "Name must be between 2 and 100 characters."
      });
    }

    if (
      typeof location !== "string" ||
      location.trim().length > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid location."
      });
    }

    if (
      !Number.isInteger(rating) ||
      rating < 1 ||
      rating > 5
    ) {
      return res.status(400).json({
        success: false,
        message: "Rating must be between 1 and 5."
      });
    }

    if (
      typeof review !== "string" ||
      review.trim().length < 10 ||
      review.trim().length > 2000
    ) {
      return res.status(400).json({
        success: false,
        message: "Review must be between 10 and 2000 characters."
      });
    }

    const { randomUUID } = await import("node:crypto");

    const newReview = {
      id: randomUUID(),
      name: name.trim(),
      location: location.trim() || null,
      rating,
      review: review.trim(),
      status: "pending",
      created_at: new Date().toISOString()
    };

    const client = await getMongoClient();

    await client
      .db("ganga_bakery")
      .collection("reviews")
      .insertOne(newReview);

    res.status(201).json({
      success: true,
      message: "Review submitted and awaiting approval.",
      id: newReview.id
    });

  } catch (error) {
    console.error("Review submission error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to submit your review."
    });
  }
});

// Return JSON for unknown API routes
app.use("/api", (req, res) => {
  res.status(404).json({
    success: false,
    message: "API route not found"
  });
});

// Serve React production website
if (process.env.NODE_ENV === "production") {
  const distPath = path.join(__dirname, "../dist");

  app.use(express.static(distPath, { redirect: false }));

  app.get("/{*splat}", (req, res) => {
    res.sendFile(path.join(distPath, "index.html"));
  });
}

// Start backend server
app.listen(PORT, HOST, () => {
  console.log(
    `Ganga Bakery backend running on http://localhost:${PORT}`
  );
});
