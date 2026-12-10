require('dotenv').config();require('express-async-errors');
const express=require('express'),cors=require('cors'),helmet=require('helmet'),rateLimit=require('express-rate-limit'),mongoSanitize=require('express-mongo-sanitize'),hpp=require('hpp'),cookieParser=require('cookie-parser'),connect=require('./config/db');
const app=express();
if (process.env.NODE_ENV==='production' && (!process.env.MONGO_URI ||
    !process.env.CLIENT_URL?.startsWith('https://') || (process.env.JWT_ACCESS_SECRET || '').length<32 ||
    /replace|example|your-generated/i.test(process.env.JWT_ACCESS_SECRET))) {
  throw new Error('Set MONGO_URI, an HTTPS CLIENT_URL and a random JWT_ACCESS_SECRET before production startup');
}
app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS || 0));
app.use(helmet());
const clientOrigin = new URL(process.env.CLIENT_URL || 'http://localhost:4000').origin;
app.use((req,res,next) => {
  if (req.headers.origin && req.headers.origin !== clientOrigin) return res.sendStatus(403);
  next();
});
app.use(cors({origin:clientOrigin, credentials:true}));
app.use(rateLimit({windowMs:900000,max:300,standardHeaders:true,legacyHeaders:false}));
app.use(['/auth','/api/auth'], rateLimit({windowMs:900000,max:35,skipSuccessfulRequests:true}));
app.post('/api/payments/webhook',express.raw({type:'application/json'}),require('./routes/payments').webhook);
app.post('/api/payments/razorpay-webhook',express.raw({type:'application/json'}),require('./routes/payments').razorpayWebhook);
app.use(express.json({limit:'1mb'}));app.use(cookieParser());app.use(mongoSanitize());app.use(hpp());const passport=require('passport');app.use(passport.initialize());
app.get('/',(req,res)=>res.json({name:'OxStore API',status:'online',version:'1.0.0',health:'/api/health'}));
app.get(['/health','/api/health'],(req,res)=>{
  const ok = require('mongoose').connection.readyState === 1;
  res.status(ok ? 200 : 503).json({ok});
});

const routes=[
  ['/auth',require('./routes/auth')],
  ['/products',require('./routes/products')],
  ['/cart',require('./routes/cart')],
  ['/wishlist',require('./routes/wishlist')],
  ['/reviews',require('./routes/reviews')],
  ['/orders',require('./routes/orders')],
  ['/payments',require('./routes/payments').router],
  ['/admin',require('./routes/admin')],
  ['/coupons',require('./routes/coupons')],
  ['/settings',require('./routes/settings')]
];

routes.forEach(([path,router])=>{
  app.use(`/api${path}`,router);
  app.use(path,router);
});
app.use((req,res)=>res.status(404).json({message:'Route not found'}));
app.use((err,req,res,next)=>{
  const status = err.status || (['CastError','ValidationError','MulterError'].includes(err.name) ? 400 : 500);
  console.error('Request failed', req.method, err.name, status);
  res.status(status).json({message:status >= 500 ? 'Internal server error' : 'Invalid request'});
});

const PORT = process.env.PORT || 5001;
const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server listening on port ${PORT}`);
  connect().catch(e => console.error('MongoDB connection error:', e));
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is busy. Exiting for clean restart.`);
    process.exit(1);
  }
});

process.on('SIGTERM', () => {
  console.log('SIGTERM received. Graceful shutdown.');
  server.close(() => process.exit(0));
});
process.on('SIGINT', () => {
  console.log('SIGINT received. Graceful shutdown.');
  server.close(() => process.exit(0));
});
