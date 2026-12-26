import mongoose, { Document, Schema } from 'mongoose';
import { hashPassword, isArgon2Hash, verifyPassword } from '../utils/password';

export interface IUser extends Document {
  name: string;
  email: string;
  password: string;
  role: 'admin' | 'staff' | 'accountant';
  businessId: mongoose.Types.ObjectId;
  businessGroupId?: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  comparePassword(candidatePassword: string): Promise<boolean>;
}

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, minlength: 6 },
    role: {
      type: String,
      enum: ['admin', 'staff', 'accountant'],
      default: 'admin',
    },
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    businessGroupId: { type: String, trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

UserSchema.set('toJSON', {
  transform(_doc, ret) {
    delete (ret as any).password;
    return ret;
  },
});

UserSchema.set('toObject', {
  transform(_doc, ret) {
    delete (ret as any).password;
    return ret;
  },
});

// Hash password before saving using Argon2id — Mongoose v8: no `next` callback needed
UserSchema.pre('save', async function () {
  if (!this.isModified('password')) return;
  const pwd = this.password as string;
  if (isArgon2Hash(pwd)) return;
  this.password = await hashPassword(pwd);
});

// Compare password method (supports Argon2id and legacy bcrypt verification)
UserSchema.methods.comparePassword = async function (
  candidatePassword: string
): Promise<boolean> {
  const { valid } = await verifyPassword(candidatePassword, this.password as string);
  return valid;
};

export default mongoose.model<IUser>('User', UserSchema);
