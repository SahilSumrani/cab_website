export default {
  transpilePackages: ['@mileway/ui'],
  poweredByHeader: false,
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: (process.env.API_INTERNAL_URL || 'http://127.0.0.1:8080') + '/api/:path*',
      },
      {
        source: '/socket.io/:path*',
        destination:
          (process.env.API_INTERNAL_URL || 'http://127.0.0.1:8080') + '/socket.io/:path*',
      },
    ];
  },
};
