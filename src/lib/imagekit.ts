import ImageKit from 'imagekit';
import { env } from '../config/env.js';
import { AppError } from './app-error.js';
export const imageKit =
  env.IMAGEKIT_PUBLIC_KEY && env.IMAGEKIT_PRIVATE_KEY && env.IMAGEKIT_URL_ENDPOINT
    ? new ImageKit({
        publicKey: env.IMAGEKIT_PUBLIC_KEY,
        privateKey: env.IMAGEKIT_PRIVATE_KEY,
        urlEndpoint: env.IMAGEKIT_URL_ENDPOINT,
      })
    : null;
export const getImageKitAuth = () => {
  if (!imageKit || !env.IMAGEKIT_PUBLIC_KEY)
    throw new AppError(503, 'Image uploads are not configured yet.');
  return { ...imageKit.getAuthenticationParameters(), publicKey: env.IMAGEKIT_PUBLIC_KEY };
};
