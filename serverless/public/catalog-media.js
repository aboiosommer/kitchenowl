import { catalogImageDimensions, catalogImagePaths } from './catalog-media-index.js';

export function catalogImagePath(categoryId) {
  if (!Object.hasOwn(catalogImagePaths, categoryId)) return null;
  return './' + catalogImagePaths[categoryId];
}

export function createCatalogThumbnail(product, fallback = null) {
  const path = catalogImagePath(product.categoryId);
  if (!path) return fallback;
  const thumbnail = document.createElement('span');
  thumbnail.className = 'catalog-thumbnail';
  thumbnail.setAttribute('aria-hidden', 'true');
  if (fallback) thumbnail.append(fallback);
  const image = document.createElement('img');
  image.className = 'catalog-thumbnail-image';
  image.alt = '';
  image.loading = 'lazy';
  image.decoding = 'async';
  image.fetchPriority = 'low';
  image.width = catalogImageDimensions.width;
  image.height = catalogImageDimensions.height;
  // Keep the image laid out while lazy-loading. display:none can suppress loading.
  image.style.visibility = 'hidden';
  image.addEventListener('load', () => {
    if (fallback) fallback.setAttribute('hidden', '');
    image.style.visibility = 'visible';
  }, { once: true });
  image.addEventListener('error', () => image.remove(), { once: true });
  thumbnail.append(image);
  image.src = path;
  return thumbnail;
}
