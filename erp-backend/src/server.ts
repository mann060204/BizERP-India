import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import connectDB from './config/db';
import { getRedisClient } from './config/redis';
import { cacheService } from './services/cache.service';
import { notFound, errorHandler } from './middlewares/error.middleware';

dotenv.config();

const app = express();
getRedisClient();

// Connect to database middleware for Serverless
app.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    res.status(500).json({ message: 'Database connection failed. Please check MONGODB_URI and IP whitelist.' });
  }
});

// Middlewares
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cors());
app.use(helmet());
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

// Routes
import authRoutes from './routes/auth.routes';
import customerRoutes from './routes/customer.routes';
import productRoutes from './routes/product.routes';
import invoiceRoutes from './routes/invoice.routes';
import quotationRoutes from './routes/quotation.routes';
import supplierRoutes from './routes/supplier.routes';
import purchaseRoutes from './routes/purchase.routes';
import purchaseOrderRoutes from './routes/purchaseOrder.routes';
import inventoryRoutes from './routes/inventory.routes';
import expenseRoutes from './routes/expense.routes';
import reportsRoutes from './routes/reports.routes';
import businessRoutes from './routes/business.routes';
import accountRoutes from './routes/account.routes';
import publicRoutes from './routes/public.routes';
import bankRoutes from './routes/bank.routes';
import salesReturnRoutes from './routes/salesReturn.routes';
import purchaseReturnRoutes from './routes/purchaseReturn.routes';
import bomRoutes from './routes/bom.routes';
import manufacturingRoutes from './routes/manufacturing.routes';
import paymentModeRoutes from './routes/paymentMode.routes';
import discountSchemeRoutes from './routes/discountSchemes.routes';
import reminderRoutes from './routes/reminder.routes';
import estimationRoutes from './routes/estimation.routes';
import reconciliationRoutes from './routes/reconciliation.routes';
import wastageRoutes from './routes/wastage.routes';
import cuttingOptimizerRoutes from './routes/cuttingOptimizer.routes';

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/customers', customerRoutes);
app.use('/api/v1/products', productRoutes);
app.use('/api/v1/invoices', invoiceRoutes);
app.use('/api/v1/quotations', quotationRoutes);
app.use('/api/v1/suppliers', supplierRoutes);
app.use('/api/v1/purchases', purchaseRoutes);
app.use('/api/v1/discount-schemes', discountSchemeRoutes);
app.use('/api/v1/purchase-orders', purchaseOrderRoutes);
app.use('/api/v1/inventory', inventoryRoutes);
app.use('/api/v1/expenses', expenseRoutes);
app.use('/api/v1/reports', reportsRoutes);
app.use('/api/v1/business', businessRoutes);
app.use('/api/v1/accounts', accountRoutes);
app.use('/api/v1/public', publicRoutes);
app.use('/api/v1/banks', bankRoutes);
app.use('/api/v1/sales-returns', salesReturnRoutes);
app.use('/api/v1/purchase-returns', purchaseReturnRoutes);
app.use('/api/v1/bom', bomRoutes);
app.use('/api/v1/manufacturing', manufacturingRoutes);
app.use('/api/v1/payment-modes', paymentModeRoutes);
app.use('/api/v1/reminders', reminderRoutes);
app.use('/api/v1/estimations', estimationRoutes);
app.use('/api/v1/reconciliation', reconciliationRoutes);
app.use('/api/v1/wastage', wastageRoutes);
app.use('/api/v1/cutting-optimizer', cuttingOptimizerRoutes);

app.get('/api/health', async (_req: Request, res: Response) => {
  const redis = await cacheService.getHealth();
  res.status(200).json({
    status: 'OK',
    message: 'ERP API is running',
    redis,
  });
});

// Error Handling
app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

// Only listen if not running as a serverless function (e.g. on Vercel)
if (process.env.NODE_ENV !== 'production' || !process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Server running in ${process.env.NODE_ENV} mode on port ${PORT}`);
  });
}

export default app;
module.exports = app;

