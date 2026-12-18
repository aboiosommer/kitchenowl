import { catalogImageDimensions, catalogImagePaths } from './catalog-media-index.js';
import { productPhotoPaths } from './catalog-photo-index.js';

export function catalogImagePath(categoryId) {
  if (!Object.hasOwn(catalogImagePaths, categoryId)) return null;
  return './' + catalogImagePaths[categoryId];
}

export function createCatalogThumbnail(product, fallback = null, original = null) {
  const illustration = catalogImagePath(product.categoryId);
  const photo = original ?? (Object.hasOwn(productPhotoPaths, product.key) ? productPhotoPaths[product.key] : null);
  if (!photo && !illustration) return fallback;
  const thumbnail = document.createElement('span');
  thumbnail.className = 'catalog-thumbnail';
  thumbnail.setAttribute('aria-hidden', 'true');
  if (fallback) thumbnail.append(fallback);

  function addImage(path, isPhoto) {
    const image = document.createElement('img');
    image.className = isPhoto ? 'catalog-thumbnail-image catalog-product-photo' : 'catalog-thumbnail-image';
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.fetchPriority = 'low';
    image.width = isPhoto ? 120 : catalogImageDimensions.width;
    image.height = isPhoto ? 80 : catalogImageDimensions.height;
    // Keeping the hidden image in layout lets native lazy loading observe it.
    image.style.visibility = 'hidden';
    image.addEventListener('load', () => {
      if (fallback) fallback.setAttribute('hidden', '');
      image.style.visibility = 'visible';
    }, { once: true });
    image.addEventListener('error', () => {
      image.remove();
      if (isPhoto && illustration) addImage(illustration, false);
    }, { once: true });
    thumbnail.append(image);
    if (isPhoto) {
      image.sizes = '88px';
      image.srcset = './' + photo[0] + ' 120w, ./' + photo[1] + ' 240w';
    }
    image.src = path;
  }

  addImage(photo ? './' + photo[0] : illustration, Boolean(photo));
  return thumbnail;
}
