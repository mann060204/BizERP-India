import { Router } from 'express';
import { getProducts, getProduct, createProduct, updateProduct, deleteProduct, createBulkProducts } from '../controllers/product.controller';
import { protect, checkLockedFY } from '../middlewares/auth.middleware';
import { CACHE_TTL, cacheResponse } from '../middlewares/cache.middleware';

const router = Router();
router.use(protect);
router.use(checkLockedFY);

router.post('/bulk', createBulkProducts);
router.get('/', cacheResponse('products', CACHE_TTL.PRODUCTS), getProducts);
router.get('/:id', cacheResponse('products', CACHE_TTL.PRODUCTS), getProduct);
router.post('/', createProduct);
router.put('/:id', updateProduct);
router.delete('/:id', deleteProduct);

export default router;
