"""AWS S3 Storage Service.

S3 버킷에 파일을 업로드/다운로드하는 서비스.
로컬 파일 시스템과 호환되는 인터페이스 제공.
"""

import asyncio
import mimetypes
from pathlib import Path
from typing import Optional, BinaryIO, Union
from urllib.parse import urljoin

import boto3
from botocore.exceptions import ClientError, NoCredentialsError

from core.config import settings
from core.logging import logger


class S3StorageService:
    """AWS S3 Storage Service."""

    def __init__(self):
        """Initialize S3 client."""
        self._client = None
        self._bucket = settings.aws_s3_bucket
        self._region = settings.aws_region
        
    @property
    def client(self):
        """Lazy initialization of S3 client."""
        if self._client is None:
            self._client = boto3.client(
                's3',
                aws_access_key_id=settings.aws_access_key_id,
                aws_secret_access_key=settings.aws_secret_access_key,
                region_name=settings.aws_region,
            )
        return self._client
    
    @property
    def bucket_name(self) -> str:
        """Get bucket name."""
        return self._bucket
    
    def get_public_url(self, key: str) -> str:
        """Get public URL for an object."""
        return f"https://{self._bucket}.s3.{self._region}.amazonaws.com/{key}"
    
    async def ensure_bucket_exists(self) -> bool:
        """Ensure the bucket exists and configure CORS/Policy."""
        loop = asyncio.get_event_loop()
        
        def _check_and_configure():
            try:
                # 1. Check/Create Bucket
                try:
                    self.client.head_bucket(Bucket=self._bucket)
                    logger.info(f"S3 bucket '{self._bucket}' exists")
                except ClientError as e:
                    error_code = e.response.get('Error', {}).get('Code', '')
                    if error_code == '404':
                        logger.info(f"Creating bucket '{self._bucket}' in {self._region}")
                        if self._region == 'us-east-1':
                            self.client.create_bucket(Bucket=self._bucket)
                        else:
                            self.client.create_bucket(
                                Bucket=self._bucket,
                                CreateBucketConfiguration={'LocationConstraint': self._region}
                            )
                        logger.info(f"S3 bucket '{self._bucket}' created")
                    else:
                        raise e

                # 1.5 Disable Block Public Access (Required for Public Policy)
                try:
                    self.client.delete_public_access_block(Bucket=self._bucket)
                    logger.info(f"Disabled Block Public Access for bucket '{self._bucket}'")
                except ClientError as e:
                    logger.warning(f"Failed to disable Block Public Access: {e}")

                # 2. Configure CORS (Critical for Remotion/Browser access)
                cors_config = {
                    'CORSRules': [{
                        'AllowedHeaders': ['*'],
                        'AllowedMethods': ['GET', 'HEAD'],
                        'AllowedOrigins': ['*'],
                        'ExposeHeaders': ['ETag'],
                        'MaxAgeSeconds': 3000
                    }]
                }
                self.client.put_bucket_cors(Bucket=self._bucket, CORSConfiguration=cors_config)
                logger.info(f"Configured CORS for bucket '{self._bucket}'")

                # 3. Configure Public Read Policy (Since ACLs are disabled)
                bucket_policy = {
                    "Version": "2012-10-17",
                    "Statement": [{
                        "Sid": "PublicReadGetObject",
                        "Effect": "Allow",
                        "Principal": "*",
                        "Action": "s3:GetObject",
                        "Resource": f"arn:aws:s3:::{self._bucket}/*"
                    }]
                }
                import json
                self.client.put_bucket_policy(Bucket=self._bucket, Policy=json.dumps(bucket_policy))
                logger.info(f"Configured Public Read Policy for bucket '{self._bucket}'")

                return True

            except ClientError as e:
                logger.error(f"S3 Bucket configuration failed: {e}")
                return False
            except NoCredentialsError:
                logger.error("AWS credentials not configured")
                return False
        
        return await loop.run_in_executor(None, _check_and_configure)
    
    async def upload_file(
        self,
        file_path: Union[str, Path],
        key: str,
        content_type: Optional[str] = None,
        public: bool = True,
    ) -> dict:
        """
        Upload a file to S3.
        
        Args:
            file_path: Local file path to upload
            key: S3 object key (path in bucket)
            content_type: MIME type (auto-detected if not provided)
            public: Make file publicly readable
            
        Returns:
            Dict with url, key, bucket info
        """
        file_path = Path(file_path)
        
        if not file_path.exists():
            raise FileNotFoundError(f"File not found: {file_path}")
        
        # Auto-detect content type
        if content_type is None:
            content_type, _ = mimetypes.guess_type(str(file_path))
            content_type = content_type or 'application/octet-stream'
        
        loop = asyncio.get_event_loop()
        
        def _upload():
            extra_args = {'ContentType': content_type}
            # if public:
            #     extra_args['ACL'] = 'public-read'
            
            self.client.upload_file(
                str(file_path),
                self._bucket,
                key,
                ExtraArgs=extra_args,
            )
            
            return {
                'key': key,
                'bucket': self._bucket,
                'url': self.get_public_url(key),
                'content_type': content_type,
                'size': file_path.stat().st_size,
            }
        
        try:
            result = await loop.run_in_executor(None, _upload)
            logger.info(f"Uploaded to S3: {key}")
            return result
        except ClientError as e:
            logger.error(f"Failed to upload to S3: {e}")
            raise
    
    async def upload_bytes(
        self,
        data: bytes,
        key: str,
        content_type: str = 'application/octet-stream',
        public: bool = True,
    ) -> dict:
        """
        Upload bytes data to S3.
        
        Args:
            data: Bytes to upload
            key: S3 object key
            content_type: MIME type
            public: Make file publicly readable
            
        Returns:
            Dict with url, key, bucket info
        """
        loop = asyncio.get_event_loop()
        
        def _upload():
            extra_args = {'ContentType': content_type}
            # if public:
            #     extra_args['ACL'] = 'public-read'
            
            self.client.put_object(
                Bucket=self._bucket,
                Key=key,
                Body=data,
                **extra_args,
            )
            
            return {
                'key': key,
                'bucket': self._bucket,
                'url': self.get_public_url(key),
                'content_type': content_type,
                'size': len(data),
            }
        
        try:
            result = await loop.run_in_executor(None, _upload)
            logger.info(f"Uploaded bytes to S3: {key}")
            return result
        except ClientError as e:
            logger.error(f"Failed to upload bytes to S3: {e}")
            raise
    
    async def download_file(
        self,
        key: str,
        destination: Union[str, Path],
    ) -> Path:
        """
        Download a file from S3.
        
        Args:
            key: S3 object key
            destination: Local path to save file
            
        Returns:
            Path to downloaded file
        """
        destination = Path(destination)
        destination.parent.mkdir(parents=True, exist_ok=True)
        
        loop = asyncio.get_event_loop()
        
        def _download():
            self.client.download_file(
                self._bucket,
                key,
                str(destination),
            )
            return destination
        
        try:
            result = await loop.run_in_executor(None, _download)
            logger.info(f"Downloaded from S3: {key} -> {destination}")
            return result
        except ClientError as e:
            logger.error(f"Failed to download from S3: {e}")
            raise
    
    async def get_presigned_url(
        self,
        key: str,
        expiration: int = 3600,
        method: str = 'get_object',
    ) -> str:
        """
        Generate a presigned URL for temporary access.
        
        Args:
            key: S3 object key
            expiration: URL expiration in seconds (default 1 hour)
            method: 'get_object' for download, 'put_object' for upload
            
        Returns:
            Presigned URL
        """
        loop = asyncio.get_event_loop()
        
        def _generate():
            return self.client.generate_presigned_url(
                method,
                Params={'Bucket': self._bucket, 'Key': key},
                ExpiresIn=expiration,
            )
        
        return await loop.run_in_executor(None, _generate)
    
    async def delete_file(self, key: str) -> bool:
        """
        Delete a file from S3.
        
        Args:
            key: S3 object key
            
        Returns:
            True if successful
        """
        loop = asyncio.get_event_loop()
        
        def _delete():
            self.client.delete_object(Bucket=self._bucket, Key=key)
            return True
        
        try:
            await loop.run_in_executor(None, _delete)
            logger.info(f"Deleted from S3: {key}")
            return True
        except ClientError as e:
            logger.error(f"Failed to delete from S3: {e}")
            return False
    
    async def list_files(self, prefix: str = '') -> list[dict]:
        """
        List files in S3 bucket.
        
        Args:
            prefix: Filter by prefix (folder path)
            
        Returns:
            List of file info dicts
        """
        loop = asyncio.get_event_loop()
        
        def _list():
            paginator = self.client.get_paginator('list_objects_v2')
            files = []
            
            for page in paginator.paginate(Bucket=self._bucket, Prefix=prefix):
                for obj in page.get('Contents', []):
                    files.append({
                        'key': obj['Key'],
                        'size': obj['Size'],
                        'last_modified': obj['LastModified'].isoformat(),
                        'url': self.get_public_url(obj['Key']),
                    })
            
            return files
        
        return await loop.run_in_executor(None, _list)
    
    async def list_folders(self, prefix: str = '') -> list[str]:
        """
        List subdirectories in S3 prefix using delimiter.
        Returns list of prefixes (e.g., ['projects/job1/', 'projects/job2/'])
        """
        loop = asyncio.get_event_loop()
        
        def _list():
            paginator = self.client.get_paginator('list_objects_v2')
            folders = []
            
            # Ensure prefix ends with / if not empty to treat as folder
            search_prefix = prefix
            if search_prefix and not search_prefix.endswith('/'):
                search_prefix += '/'

            for page in paginator.paginate(Bucket=self._bucket, Prefix=search_prefix, Delimiter='/'):
                for p in page.get('CommonPrefixes', []):
                    folders.append(p['Prefix'])
            
            return folders
        
        return await loop.run_in_executor(None, _list)

    async def upload_json(self, data: dict, key: str) -> dict:
        """
        Upload JSON data to S3.

        Args:
            data: Dictionary to upload as JSON
            key: S3 object key

        Returns:
            Dict with url, key, bucket info
        """
        import json
        json_bytes = json.dumps(data, ensure_ascii=False, indent=2).encode('utf-8')
        return await self.upload_bytes(
            json_bytes,
            key,
            content_type='application/json',
            public=True,
        )

    async def read_json(self, key: str) -> Optional[dict]:
        """Read JSON file content from S3."""
        import json
        loop = asyncio.get_event_loop()
        
        def _read():
            try:
                response = self.client.get_object(Bucket=self._bucket, Key=key)
                return json.loads(response['Body'].read().decode('utf-8'))
            except ClientError as e:
                # logger.warning(f"Failed to read JSON from S3 {key}: {e}")
                return None
            except Exception as e:
                logger.error(f"Error parsing JSON from S3 {key}: {e}")
                return None
        
        return await loop.run_in_executor(None, _read)

    async def file_exists(self, key: str) -> bool:
        """Check if a file exists in S3."""
        loop = asyncio.get_event_loop()
        
        def _check():
            try:
                self.client.head_object(Bucket=self._bucket, Key=key)
                return True
            except ClientError:
                return False
        
        return await loop.run_in_executor(None, _check)


# Singleton instance
s3_storage = S3StorageService()


# Helper function for hybrid storage (local + S3)
async def save_file_to_storage(
    file_path: Path,
    relative_key: str,
    keep_local: bool = False,
) -> str:
    """
    Save file to storage (S3 if enabled, otherwise local).
    
    Args:
        file_path: Local file path
        relative_key: Key/path for storage (e.g., "output/job123/video.mp4")
        keep_local: Keep local file after S3 upload
        
    Returns:
        URL to access the file
    """
    if settings.use_s3_storage:
        try:
            result = await s3_storage.upload_file(file_path, relative_key)
            
            if not keep_local:
                # Optionally delete local file after successful upload
                try:
                    file_path.unlink()
                except Exception as e:
                    logger.warning(f"Failed to delete local file after S3 upload: {e}")
            
            return result['url']
        except Exception as e:
            logger.error(f"S3 upload failed, falling back to local: {e}")
    
    # Fallback to local URL
    return f"/api/{relative_key}"


async def get_file_url(relative_key: str, local_path: Optional[Path] = None) -> str:
    """
    Get URL for a file.
    
    Args:
        relative_key: Key/path (e.g., "output/job123/video.mp4")
        local_path: Local path if known
        
    Returns:
        URL to access the file
    """
    if settings.use_s3_storage:
        # Check if file exists in S3
        if await s3_storage.file_exists(relative_key):
            return s3_storage.get_public_url(relative_key)
        
        # If local file exists, upload it to S3
        if local_path and local_path.exists():
            result = await s3_storage.upload_file(local_path, relative_key)
            return result['url']
    
    # Fallback to local URL
    return f"/api/{relative_key}"
