import { Router } from 'express';
import { protect, checkLockedFY } from '../middlewares/auth.middleware';
import {
  getWastageReport,
  createWastageEntry,
  updateWastageEntry,
  deleteWastageEntry,
  listCutPieces,
  createCutPiece,
  updateCutPiece,
  topUpCutPiece,
  moveCutPieceToDead,
  consumeCutPiece,
  getCutPieceSettings,
  updateCutPieceSettings,
} from '../controllers/wastage.controller';

const router = Router();

router.use(protect);
router.use(checkLockedFY);

router.route('/settings')
  .get(getCutPieceSettings)
  .put(updateCutPieceSettings);

router.route('/cut-pieces')
  .get(listCutPieces)
  .post(createCutPiece);

router.put('/cut-pieces/:id', updateCutPiece);
router.post('/cut-pieces/:id/topup', topUpCutPiece);
router.post('/cut-pieces/:id/dead', moveCutPieceToDead);
router.post('/cut-pieces/:id/consume', consumeCutPiece);

router.route('/')
  .get(getWastageReport)
  .post(createWastageEntry);

router.route('/:id')
  .put(updateWastageEntry)
  .delete(deleteWastageEntry);

export default router;
