import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import md5 from 'md5';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';

import { sendMail } from '../services/Mail.js';

const { AUTH_SECRET, JWT_EXPIRES_IN, USER_SECRET, MAIL_USER } = process.env;

const hashPassword = (password) => md5(md5(password) + USER_SECRET);

const cleanFile = (file) => {
  if (file && fs.existsSync(file.path)) fs.unlinkSync(file.path);
};

export default {
  async registration(req, res, next) {
    try {
      const { username, email, password } = req.body;

      const existingUser = await User.findOne({ where: { email } });
      if (existingUser) {
        cleanFile(req.file);
        return res.status(409).json({ success: false, error: 'Email already registered' });
      }

      const profilePicture = req.file
        ? path.normalize(req.file.path).replace(/\\/g, '/')
        : null;

      const hashedPassword = hashPassword(password);
      const activationToken = uuidv4();

      const user = await User.create({
        username,
        email,
        password: hashedPassword,
        profilePicture,
        activationToken,
        isActive: false
      });

      const activationLink = `http://localhost:3000/api/auth/activate?token=${activationToken}`;

      await sendMail({
        to: email,
        subject: 'Activate Your Account',
        template: 'activate',
        templateData: {
          username,
          activationLink
        }
      });

      const newUser = await User.findByPk(user.id, {
        attributes: { exclude: ['password'] }
      });

      return res.status(201).json({
        success: true,
        message: 'User registered successfully. Check email to activate account.',
        user: newUser
      });

    } catch (error) {
      cleanFile(req.file);
      next(error);
    }
  },
  // Activate account
  async activate(req, res, next) {
    try {
      const { token } = req.query;
      const user = await User.findOne({ where: { activationToken: token } });

      if (!user) return res.status(400).json({ success: false, error: 'Invalid activation token' });

      user.isActive = true;
      user.activationToken = null;
      await user.save();

      return res.status(200).json({ success: true, message: 'Account activated successfully' });
    } catch (err) {
      next(err);
    }
  },

  async login(req, res, next) {
    try {
      const { email, password } = req.body;
      const user = await User.findOne({ where: { email } });
      const hashedPassword = hashPassword(password);

      if (!user || user.password !== hashedPassword) {
        return res.status(401).json({ success: false, error: 'Invalid credentials' });
      }

      if (!user.isActive) {
        return res.status(403).json({ success: false, error: 'Activate your account first' });
      }

      const token = jwt.sign({ id: user.id, email: user.email }, AUTH_SECRET, { expiresIn: JWT_EXPIRES_IN });
      const userData = await User.findByPk(user.id, { attributes: { exclude: ['password'] } });

      return res.status(200).json({ success: true, message: 'Login successful', token, data: userData });
    } catch (err) {
      next(err);
    }
  },

  async profile(req, res, next) {
    try {
      const user = await User.findByPk(req.userId, { attributes: { exclude: ['password'] } });
      if (!user) return res.status(404).json({ success: false, error: 'User not found' });

      return res.json({ success: true, user });
    } catch (err) {
      next(err);
    }
  },




  async forgotPassword(req, res, next) {
    try {
      const { email } = req.body;
      const user = await User.findOne({ where: { email } });

      if (!user) {
        return res.status(200).json({
          success: true,
          message: 'If this email exists, a reset link has been sent.'
        });
      }

      const resetToken = jwt.sign(
        { id: user.id, email: user.email },
        AUTH_SECRET,
        { expiresIn: '1h' }
      );

      user.resetToken = resetToken;
      await user.save();

      const resetLink = `http://localhost:3000/api/auth/reset-password?token=${resetToken}`;

      await sendMail({
        to: email,
        subject: 'Password Reset Request',
        template: 'reset-password',
        templateData: { username: user.username, resetLink }
      });

      return res.status(200).json({
        success: true,
        message: 'If this email exists, a reset link has been sent.'
      });

    } catch (err) {
      next(err);
    }
  },


  async resetPassword(req, res, next) {
    try {
      const {token} = req.query;
      const {newPassword, confirmPassword} = req.body;

      if (newPassword !== confirmPassword) {
        return res.status(400).json({success: false, error: 'Passwords do not match'});
      }
      console.log(token,666)

      const user = await User.findOne({where: {resetToken: token}});

      console.log(user,777)
      if (!user || !user.resetTokenExp || user.resetTokenExp < Date.now()) {
        return res.status(400).json({success: false, error: 'Invalid or expired token'});
      }


      const {USER_SECRET} = process.env;
      user.password = md5(md5(newPassword) + USER_SECRET);
      user.resetToken = null;
      user.resetTokenExp = null;
      await user.save();

      return res.json({success: true, message: 'Password has been reset successfully'});

    } catch (err) {
      console.log(err)
      next(err);
    }
  },

  async uploadProfilePicture(req, res, next) {
    try {
      if (!req.file) return res.status(400).json({ success: false, error: 'No file uploaded' });

      const user = await User.findByPk(req.userId);
      if (!user) return res.status(404).json({ success: false, error: 'User not found' });

      // Delete old picture if exists
      if (user.profilePicture) {
        try { fs.unlinkSync(user.profilePicture); } catch (e) { console.warn('Old picture not deleted:', e.message); }
      }

      // Update new picture
      const newPath = path.normalize(req.file.path).replace(/\\/g, '/');
      user.profilePicture = newPath;
      await user.save();

      return res.status(200).json({ success: true, message: 'Profile picture updated', data: { profilePicture: user.profilePicture } });
    } catch (err) {
      next(err);
    }
  }
};
