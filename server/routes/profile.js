import { Router } from 'express';
import { createProfile, getProfile, updateProfile } from '../controllers/profileController.js';
import { protect } from '../middleware/auth.js';

const router = Router();

router.use(protect);

router.post('/create', createProfile);
router.get('/:userId', getProfile);
router.put('/:userId', updateProfile);

export default router;
