# AWS deployment runbook

This runbook is the production deployment boundary for FlowForge. The application has not been deployed by this document. The CloudFormation templates in `infra/aws/` define the AWS resources; deployment must wait until the AWS account is verified and an authorized deployment identity is available.

## Target profile

- AWS region: `ap-south-1` (Mumbai), matching the deployment preference already selected for this project.
- Edge: CloudFront with its generated `cloudfront.net` hostname for the initial launch.
- Application: ECS Fargate service with at least two tasks spread across availability zones, behind an Application Load Balancer.
- Database: private Amazon RDS for MySQL with Multi-AZ, encrypted storage, TLS required for client connections, automated backups, and no public endpoint.
- Egress: private application subnets with one NAT Gateway per availability zone for the resilient profile. A subnet network ACL permits DNS, app-to-MySQL, ALB response traffic, the ECS task-credentials endpoint, and outbound HTTPS, and denies other RFC1918, link-local, carrier NAT, benchmark, documentation, multicast, and reserved IPv4 destinations. This adds a network-level barrier if an allow-listed integration hostname resolves to an internal address.
- Secrets: AWS Secrets Manager, injected at task start; never committed to the repository or baked into images.
- Operations: CloudWatch logs, alarms for task health/5xx/CPU/memory/database storage, and an authenticated metrics scrape endpoint.
- Infrastructure as code: separate CloudFormation foundation and application stacks in `infra/aws/foundation.yml` and `infra/aws/application.yml`.

This profile includes billable resources. Use a budget alert before provisioning; NAT, Multi-AZ database, load balancer, and Fargate charges continue while running.

## Access gate

Before creating resources, verify all of the following using the intended AWS account:

1. Account verification and billing are active, with no support or identity hold.
2. The deployment identity can assume a least-privilege deployment role in `ap-south-1`.
3. GitHub Actions has an OIDC provider and role configured if CI/CD deployment is enabled.
4. The account has service quotas for ECS/Fargate, VPC addresses, load balancers, RDS, and ECR.
5. The CloudFront hostname can reach the application health endpoint; custom domain and ACM are a separate later step.
6. The foundation VPC CIDR `10.20.0.0/16` does not overlap an existing network that needs to connect to FlowForge.

Confirm identity without printing credentials:

```sh
aws sts get-caller-identity
aws configure get region
```

The region must be `ap-south-1`. Do not use long-lived access keys in GitHub Actions; use OIDC role assumption.

## Release sequence

1. Deploy `infra/aws/foundation.yml` as `flowforge-foundation` in `ap-south-1`. It creates the VPC, two public and four private subnets, a NAT Gateway in each AZ, ECR with immutable tags and image scanning, and private encrypted Multi-AZ RDS with automated backups and a generated master secret.
   ```sh
   aws cloudformation deploy --region ap-south-1 --stack-name flowforge-foundation --template-file infra/aws/foundation.yml
   aws cloudformation describe-stacks --region ap-south-1 --stack-name flowforge-foundation --query 'Stacks[0].Outputs'
   ```
2. Build and push an immutable x86_64 image to the ECR URI from the foundation stack output. Use the repository’s existing Dockerfile and tag the image with the commit SHA.
   ```sh
   aws ecr get-login-password --region ap-south-1 | docker login --username AWS --password-stdin <account-id>.dkr.ecr.ap-south-1.amazonaws.com
   docker buildx build --platform linux/amd64 -t <ecr-repository-uri>:<commit-sha> --push .
   ```
3. Create a separate least-privilege MySQL application user and password. Connect from a controlled session attached to the VPC, read the master secret only for this setup, and grant access only to the FlowForge schema, including the DDL privileges needed for Drizzle migrations. For example, create `flowforge_app` with `SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES, CREATE TEMPORARY TABLES, LOCK TABLES` on `flowforge.*`. Store the matching app credentials as JSON keys `username` and `password` in a new Secrets Manager secret. Never inject the RDS master credentials into the application task.
4. Create the application secret JSON in Secrets Manager. Include these keys (use empty strings for unconfigured optional providers): `jwt_secret`, `mfa_encryption_key`, `metrics_token`, `openai_api_key`, `anthropic_api_key`, `google_api_key`, `azure_openai_api_key`, `sendgrid_api_key`, and `oidc_client_secret`. Use a long random JWT secret, a valid MFA encryption key, and a metrics token of at least 32 bytes.
5. Look up the CloudFront origin-facing managed prefix list ID in `ap-south-1`. Generate a unique origin token locally with `openssl rand -hex 32`; do not commit it or paste it into chat. Deploy `infra/aws/application.yml` as `flowforge-application` with the foundation stack name, immutable image URI, both secret ARNs, prefix list ID, the origin token, and selected provider configuration. The token is a NoEcho parameter. The ALB listener returns `403` unless the request includes the matching header injected by this CloudFront distribution, so callers cannot bypass the edge by using the ALB hostname. The service starts at desired count zero so migrations cannot race application traffic.
   ```sh
   aws ec2 describe-managed-prefix-lists --region ap-south-1 --filters Name=prefix-list-name,Values=com.amazonaws.global.cloudfront.origin-facing --query 'PrefixLists[0].PrefixListId' --output text
   aws cloudformation deploy --region ap-south-1 --stack-name flowforge-application --template-file infra/aws/application.yml --capabilities CAPABILITY_IAM --parameter-overrides FoundationStackName=flowforge-foundation AppImageUri=<immutable-ecr-image-uri> DatabaseAppSecretArn=<database-app-secret-arn> ApplicationSecretArn=<application-secret-arn> CloudFrontOriginPrefixListId=<regional-prefix-list-id> OriginVerifyToken="$ORIGIN_VERIFY_TOKEN" DesiredCount=0
   ```
6. Run the stack’s `MigrationTaskDefinitionArn` as a one-off Fargate task in the exported private app subnets and `AppSecurityGroupId`. Wait for the task to stop and confirm container exit code `0`; inspect the migration log stream if it fails.
   ```sh
   SUBNETS=$(aws cloudformation describe-stacks --region ap-south-1 --stack-name flowforge-foundation --query "Stacks[0].Outputs[?OutputKey=='AppSubnetIds'].OutputValue" --output text)
   APP_SG=$(aws cloudformation describe-stacks --region ap-south-1 --stack-name flowforge-application --query "Stacks[0].Outputs[?OutputKey=='AppSecurityGroupId'].OutputValue" --output text)
   CLUSTER=$(aws cloudformation describe-stacks --region ap-south-1 --stack-name flowforge-application --query "Stacks[0].Outputs[?OutputKey=='EcsClusterName'].OutputValue" --output text)
   MIGRATION_TASK=$(aws cloudformation describe-stacks --region ap-south-1 --stack-name flowforge-application --query "Stacks[0].Outputs[?OutputKey=='MigrationTaskDefinitionArn'].OutputValue" --output text)
   TASK_ARN=$(aws ecs run-task --region ap-south-1 --cluster "$CLUSTER" --task-definition "$MIGRATION_TASK" --launch-type FARGATE --network-configuration "awsvpcConfiguration={subnets=[$SUBNETS],securityGroups=[$APP_SG],assignPublicIp=DISABLED}" --query 'tasks[0].taskArn' --output text)
   aws ecs wait tasks-stopped --region ap-south-1 --cluster "$CLUSTER" --tasks "$TASK_ARN"
   aws ecs describe-tasks --region ap-south-1 --cluster "$CLUSTER" --tasks "$TASK_ARN" --query 'tasks[0].containers[0].exitCode' --output text
   ```
7. Set `AppBaseUrl` to the stack’s CloudFront URL, then update `DesiredCount` to `2`. The stack then enables CPU target tracking with a minimum of two tasks. Wait until the ECS service and ALB targets are healthy.
   ```sh
   CLOUDFRONT_URL=$(aws cloudformation describe-stacks --region ap-south-1 --stack-name flowforge-application --query "Stacks[0].Outputs[?OutputKey=='CloudFrontUrl'].OutputValue" --output text)
   aws cloudformation update-stack --region ap-south-1 --stack-name flowforge-application --use-previous-template --parameters ParameterKey=DesiredCount,ParameterValue=2 ParameterKey=AppBaseUrl,ParameterValue="$CLOUDFRONT_URL"
   aws cloudformation wait stack-update-complete --region ap-south-1 --stack-name flowforge-application
   aws ecs wait services-stable --region ap-south-1 --cluster "$CLUSTER" --services "$(aws cloudformation describe-stacks --region ap-south-1 --stack-name flowforge-application --query "Stacks[0].Outputs[?OutputKey=='EcsServiceName'].OutputValue" --output text)"
   ```
8. Configure CloudWatch log retention and alarms, SNS email subscription confirmation, budget notifications, and backup alerts. Verify an RDS restore in a separate environment.
9. Run smoke checks against the CloudFront hostname: registration, sign-in, password recovery email, workflow dry run, one configured AI provider, webhook/trigger, and authenticated metrics scrape.

The ALB security group accepts traffic only from the regional CloudFront origin-facing prefix list, and its listener requires a private per-deployment header token before forwarding requests to the service. CloudFront enforces HTTPS for viewers; its ALB origin uses HTTP because the temporary CloudFront hostname cannot provide an ACM certificate for the ALB. Add a custom domain and regional ACM certificate before requiring encrypted CloudFront-to-ALB transport. The RDS MySQL parameter group requires TLS, and the app and migration tasks enable certificate verification through Node's system trust store. Rotate the origin token by updating the application stack and allow CloudFront time to propagate the matching value.

## Required production configuration

- `FLOWFORGE_METRICS_TOKEN`: random value of at least 32 bytes; store in Secrets Manager.
- `FLOWFORGE_HTTP_ALLOWED_HOSTS`: comma-separated exact hostnames for live workflow HTTP integrations. Keep empty until reviewed destinations are known.
- AI credentials: add only providers actually configured in the workspace. Gemini requires `GOOGLE_API_KEY`; Azure requires `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_ENDPOINT`, and `AZURE_OPENAI_DEPLOYMENT`.
- `EMAIL_PROVIDER`, `EMAIL_FROM`, and provider credential must be configured and verified before password recovery is advertised as operational.
- `APP_BASE_URL` and OIDC redirect URL must use the deployed HTTPS hostname.
- Bedrock uses the ECS task role, not access keys. Set `BedrockEnabled=true`, choose a model, and provide the exact `BedrockModelArn`; the app stack grants invoke rights only to that ARN.

## Current status

No AWS resources were created during this work. The local environment has no AWS CLI, shared credential files, or AWS credential environment variables. The available browser is at the AWS sign-in page and requires the account owner to authenticate before I can check current verification status or proceed. The prior support-case status was last observed as in progress on 2026-10-22 and is stale. Local builds and CloudFormation lint do not establish hosted readiness.
