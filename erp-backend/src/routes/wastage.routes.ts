import { Router } from 'express';
import { protect, checkLockedFY } from '../middlewares/auth.middleware';
import {
  getWastageReport,
  createWastageEntry,
  updateWastageEntry,
  deleteWastageEntry,
  listCutPieces,
  consumeCutPiece,
} from '../controllers/wastage.controller';

const router = Router();

router.use(protect);
router.use(checkLockedFY);

router.get('/cut-pieces', listCutPieces);
router.post('/cut-pieces/:id/consume', consumeCutPiece);

router.route('/')
  .get(getWastageReport)
  .post(createWastageEntry);

router.route('/:id')
  .put(updateWastageEntry)
  .delete(deleteWastageEntry);

export default router;
