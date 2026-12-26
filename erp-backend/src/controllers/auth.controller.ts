import { Request, Response } from 'express';
import Business from '../models/Business.model';
import User from '../models/User.model';
import { generateToken } from '../utils/jwt';
import { hashPassword, validatePasswordStrength, verifyPassword } from '../utils/password';

// @desc   Register a new business + admin user
// @route  POST /api/v1/auth/register
// @access Public
export const register = async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      businessName, ownerName, gstin, pan, mobile, email, password,
      businessType, address, financialYearStart, financialYearLabel, invoicePrefix, bankDetails, isCompositionScheme,
    } = req.body;

    const pwdCheck = validatePasswordStrength(password);
    if (!pwdCheck.valid) {
      res.status(400).json({ message: pwdCheck.message || 'Password does not meet security requirements' });
      return;
    }

    // Check if user already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      res.status(400).json({ message: 'An account with this email already exists' });
      return;
    }

    // Check GSTIN uniqueness if provided
    if (gstin) {
      const existingBusiness = await Business.findOne({ gstin });
      if (existingBusiness) {
        res.status(400).json({ message: 'A business with this GSTIN already exists' });
        return;
      }
    }

    // Create Business
    const business = await Business.create({
      businessName, ownerName, gstin, pan, mobile, email,
      businessType: businessType || 'Retail',
      address: address || {},
      financialYearStart: financialYearStart || 4,
      invoicePrefix: invoicePrefix || 'INV',
      bankDetails: bankDetails || {},
      isCompositionScheme: isCompositionScheme || false,
    });

    const currentYear = new Date().getFullYear();
    business.businessGroupId = (business._id as any).toString();
    business.financialYearLabel = financialYearLabel && financialYearLabel.trim() !== '' ? financialYearLabel : `FY ${currentYear}-${(currentYear + 1).toString().slice(2)}`;
    await business.save();

    // Create Admin User
    const user = await User.create({
      name: ownerName,
      email,
      password,
      role: 'admin',
      businessId: business._id,
      businessGroupId: business.businessGroupId,
    });

    const token = generateToken(
      (user._id as any).toString(),
      (business._id as any).toString(),
      user.role
    );

    res.status(201).json({
      message: 'Business registered successfully',
      token,
      user: { id: user._id, name: user.name, email: user.email, role: user.role },
      business: { id: business._id, businessName: business.businessName, gstin: business.gstin },
    });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

// @desc   Login user
// @route  POST /api/v1/auth/login
// @access Public
export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      res.status(400).json({ message: 'Please provide email and password' });
      return;
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      res.status(401).json({ message: 'Invalid email or password' });
      return;
    }

    const check = await verifyPassword(String(password), user.password as string);
    if (!check.valid) {
      res.status(401).json({ message: 'Invalid email or password' });
      return;
    }

    if (!user.isActive) {
      res.status(403).json({ message: 'Account is deactivated. Contact your admin.' });
      return;
    }

    // Seamless atomic migration from legacy bcrypt/outdated params to Argon2id
    if (check.needsUpgrade) {
      try {
        const upgradedHash = await hashPassword(String(password));
        await User.updateOne(
          { _id: user._id, password: user.password },
          { $set: { password: upgradedHash } }
        );
      } catch {
        // Non-fatal: login still succeeds and upgrades on next login
      }
    }

    const token = generateToken(
      (user._id as any).toString(),
      user.businessId.toString(),
      user.role
    );

    res.status(200).json({
      message: 'Login successful',
      token,
      user: { id: user._id, name: user.name, email: user.email, role: user.role },
      businessId: user.businessId,
    });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

// @desc   Get current logged-in user profile
// @route  GET /api/v1/auth/me
// @access Private
export const getMe = async (req: any, res: Response): Promise<void> => {
  try {
    const user = await User.findById(req.user.userId).select('-password').populate('businessId');
    if (!user) {
      res.status(404).json({ message: 'User not found' });
      return;
    }
    res.status(200).json({ user });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

// @desc   Change password
// @route  PUT /api/v1/auth/change-password
// @access Private
export const changePassword = async (req: any, res: Response): Promise<void> => {
  try {
    const { oldPassword, newPassword } = req.body;
    if (!oldPassword || !newPassword) {
      res.status(400).json({ message: 'Current and new passwords are required' });
      return;
    }
    const pwdCheck = validatePasswordStrength(newPassword);
    if (!pwdCheck.valid) {
      res.status(400).json({ message: pwdCheck.message || 'New password does not meet security requirements' });
      return;
    }
    if (oldPassword === newPassword) {
      res.status(400).json({ message: 'New password must differ from current password' });
      return;
    }
    const user = await User.findById(req.user.userId);
    if (!user) {
      res.status(404).json({ message: 'User not found' });
      return;
    }
    const { valid } = await verifyPassword(String(oldPassword), user.password as string);
    if (!valid) {
      res.status(401).json({ message: 'Current password is incorrect' });
      return;
    }
    user.password = String(newPassword);
    await user.save();
    res.status(200).json({ message: 'Password changed successfully' });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};
