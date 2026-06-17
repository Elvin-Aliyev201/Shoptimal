import type { Application } from 'express';
import swaggerUi from 'swagger-ui-express';

export const spec = {
  openapi: '3.0.3' as const,
  info: {
    title: 'Shoptimal · Auth Service',
    version: '1.0.0',
    description:
      'OTP-based email auth (no password). Two user types: `user` (regular buyer) and `company` (seller). Companies can create a Company with name, phone, and address (lat/lng).',
  },
  servers: [{ url: 'http://localhost:4001', description: 'local' }],
  tags: [
    { name: 'auth', description: 'Email OTP registration / login' },
    { name: 'me', description: 'Authenticated user profile & company' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      UserType: { type: 'string', enum: ['user', 'company'] },
      OtpPurpose: { type: 'string', enum: ['register', 'login'] },
      Address: {
        type: 'object',
        required: ['name', 'latitude', 'longitude'],
        properties: {
          name: { type: 'string', example: 'HQ — Baku Office' },
          latitude: { type: 'number', format: 'double', example: 40.4093 },
          longitude: { type: 'number', format: 'double', example: 49.8671 },
        },
      },
      AuthSuccess: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          token: { type: 'string', description: 'JWT access token' },
          user: {
            type: 'object',
            properties: {
              id: { type: 'string', format: 'uuid' },
              email: { type: 'string', format: 'email' },
              userType: { $ref: '#/components/schemas/UserType' },
              companyId: { type: 'string', format: 'uuid', nullable: true },
            },
          },
        },
      },
      Company: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          slug: { type: 'string' },
          name: { type: 'string' },
          phone: { type: 'string', nullable: true },
          description: { type: 'string', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
          addresses: {
            type: 'array',
            items: {
              allOf: [
                { $ref: '#/components/schemas/Address' },
                {
                  type: 'object',
                  properties: {
                    id: { type: 'string', format: 'uuid' },
                    companyId: { type: 'string', format: 'uuid' },
                  },
                },
              ],
            },
          },
        },
      },
      Error: {
        type: 'object',
        properties: {
          error: { type: 'string' },
          message: { type: 'string' },
          details: { type: 'object', nullable: true },
        },
      },
    },
  },
  paths: {
    '/health': {
      get: {
        summary: 'Liveness probe',
        responses: { '200': { description: 'OK' } },
      },
    },
    '/register': {
      post: {
        summary: 'Start registration — sends OTP to email',
        tags: ['auth'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'userType'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  userType: { $ref: '#/components/schemas/UserType' },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'OTP sent' },
          '409': {
            description: 'Email already registered',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
          },
        },
      },
    },
    '/verify-register': {
      post: {
        summary: 'Confirm registration OTP — returns JWT',
        tags: ['auth'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'code'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  code: { type: 'string', minLength: 6, maxLength: 6 },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Verified',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/AuthSuccess' } },
            },
          },
          '400': { description: 'Invalid/expired OTP' },
        },
      },
    },
    '/login': {
      post: {
        summary: 'Start login — sends OTP to email',
        tags: ['auth'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email'],
                properties: { email: { type: 'string', format: 'email' } },
              },
            },
          },
        },
        responses: {
          '200': { description: 'OTP sent' },
          '404': { description: 'No verified account' },
        },
      },
    },
    '/verify-login': {
      post: {
        summary: 'Confirm login OTP — returns JWT',
        tags: ['auth'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'code'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  code: { type: 'string', minLength: 6, maxLength: 6 },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Logged in',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/AuthSuccess' } },
            },
          },
        },
      },
    },
    '/resend-otp': {
      post: {
        summary: 'Re-send OTP for register or login',
        tags: ['auth'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'purpose'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  purpose: { $ref: '#/components/schemas/OtpPurpose' },
                },
              },
            },
          },
        },
        responses: { '200': { description: 'OTP re-sent' } },
      },
    },
    '/logout': {
      post: {
        summary: 'Logout — client must drop the token',
        tags: ['auth'],
        responses: { '204': { description: 'OK' } },
      },
    },
    '/me': {
      get: {
        summary: 'Get current user profile (incl. company if any)',
        tags: ['me'],
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Profile' }, '401': { description: 'Unauthorized' } },
      },
    },
    '/me/contact': {
      patch: {
        summary: 'Update contact info — only for userType=user',
        tags: ['me'],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  phone: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Updated' },
          '403': { description: 'Forbidden — companies cannot use this endpoint' },
        },
      },
    },
    '/me/company': {
      post: {
        summary: 'Create company — only for userType=company',
        tags: ['me'],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'phone', 'address'],
                properties: {
                  name: { type: 'string', example: 'Acme Coffee' },
                  phone: { type: 'string', example: '+994501234567' },
                  address: { $ref: '#/components/schemas/Address' },
                },
              },
            },
          },
        },
        responses: {
          '201': {
            description: 'Company created — returns refreshed JWT with companyId',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    ok: { type: 'boolean' },
                    token: { type: 'string' },
                    company: { $ref: '#/components/schemas/Company' },
                  },
                },
              },
            },
          },
          '403': { description: 'Forbidden — regular users cannot create a company' },
          '409': { description: 'User already owns a company' },
        },
      },
    },
    '/me/company/addresses': {
      post: {
        summary: 'Add another address to the company',
        tags: ['me'],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/Address' } },
          },
        },
        responses: {
          '201': { description: 'Address created' },
          '400': { description: 'No company yet' },
          '403': { description: 'Forbidden' },
        },
      },
    },
  },
};

export function mountSwagger(app: Application, basePath = '/docs') {
  app.get(`${basePath}.json`, (_req, res) => res.json(spec));
  app.use(basePath, swaggerUi.serveFiles(spec, {}), swaggerUi.setup(spec));
}
