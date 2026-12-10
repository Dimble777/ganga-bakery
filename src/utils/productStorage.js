


// Convert product image paths into valid URLs.
export const getProductImageUrl = (image) => {
  if (!image || typeof image !== "string") {
    return "";
  }

  const imagePath = image.trim();

  // Keep complete URLs unchanged.
  if (
    /^(https?:|data:|blob:)/i.test(imagePath) ||
    imagePath.startsWith("//")
  ) {
    return imagePath;
  }

  const base = import.meta.env.BASE_URL || "/";
  const cleanPath = imagePath.replace(/^\/+/, "");

  // Avoid adding the base path twice.
  if (imagePath.startsWith(base)) {
    return imagePath;
  }

  return `${base}${cleanPath}`;
};

/// Load all products from MongoDB.

export const getProducts = async () => {
  const response = await fetch("/api/products");

  if (!response.ok) {
    throw new Error("Could not load products from MongoDB");
  }

  const data = await response.json();

  if (!Array.isArray(data)) {
    throw new Error("Invalid product data received");
  }

  return data.sort((a, b) => a.id - b.id);
};



// MongoDB is the primary source of product data.
// Cache featured products for 60 seconds.
let featuredProductsCache = null;
let featuredProductsCacheTime = 0;
let featuredProductsRequest = null;

const FEATURED_CACHE_DURATION = 60 * 1000;

export const getFeaturedProducts = async () => {
  const now = Date.now();

  if (
    featuredProductsCache !== null &&
    now - featuredProductsCacheTime < FEATURED_CACHE_DURATION
  ) {
    return featuredProductsCache;
  }

  if (featuredProductsRequest) {
    return featuredProductsRequest;
  }

  featuredProductsRequest = (async () => {
  const products = await getProducts();

  featuredProductsCache = products.filter(
    (product) => product.featured === true
  );

  featuredProductsCacheTime = Date.now();

  return featuredProductsCache;
})();

  try {
    return await featuredProductsRequest;
  } finally {
    featuredProductsRequest = null;
  }
};

// Cache category products for 60 seconds.
const categoryProductsCache = new Map();
const categoryProductsRequests = new Map();

const CATEGORY_CACHE_DURATION = 60 * 1000;

export const getProductsByCategory = async (category) => {
  const now = Date.now();
  const cached = categoryProductsCache.get(category);

  if (
    cached &&
    now - cached.time < CATEGORY_CACHE_DURATION
  ) {
    return cached.products;
  }

  if (categoryProductsRequests.has(category)) {
    return categoryProductsRequests.get(category);
  }

  const request = (async () => {
  const allProducts = await getProducts();

  const products = allProducts.filter(
    (product) => product.category === category
  );

  categoryProductsCache.set(category, {
    products,
    time: Date.now(),
  });

  return products;
})();

  categoryProductsRequests.set(category, request);

  try {
    return await request;
  } finally {
    categoryProductsRequests.delete(category);
  }
};
