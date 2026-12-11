const mongoose = require('mongoose');

const globalState = global;

async function connectDatabase() {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is not set');
  }

  if (!globalState.__ebcMongooseConnection) {
    globalState.__ebcMongooseConnection = {
      promise: null,
      connection: null,
    };
  }

  const cached = globalState.__ebcMongooseConnection;

  if (cached.connection?.readyState === 1) {
    return cached.connection;
  }

  if (!cached.promise) {
    cached.promise = mongoose.connect(process.env.MONGODB_URI, {
      maxPoolSize: 10,
    }).then((connection) => {
      cached.connection = connection;
      return connection;
    }).catch((error) => {
      cached.promise = null;
      throw error;
    });
  }

  return cached.promise;
}

module.exports = { connectDatabase, mongoose };
