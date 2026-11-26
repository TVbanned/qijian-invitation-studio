# 部署说明

本项目是纯前端静态应用，可以部署到任意静态托管服务。

## 构建

```bash
npm ci
npm run build
```

生产文件位于 `dist/`。默认生产基础路径为 `/invitation/`；在 GitHub Actions 中会自动切换到仓库子路径。

## GitHub Pages

仓库包含 `.github/workflows/deploy-pages.yml`。推送至 `main` 分支后，GitHub Actions 会自动构建并发布 GitHub Pages。

## 自有服务器

以下命令中的变量需要替换为你自己的服务器信息：

```bash
npm run build
scp -i "$SSH_KEY" -r dist "$SERVER_HOST:$DEPLOY_PATH/_app_new"
ssh -i "$SSH_KEY" "$SERVER_HOST" \
  'backup="$DEPLOY_PATH/app_backup_$(date +%Y%m%d_%H%M%S)"; mv "$DEPLOY_PATH/app" "$backup" && mv "$DEPLOY_PATH/_app_new" "$DEPLOY_PATH/app"'
```

服务器需要将站点路径指向部署后的 `app/` 目录，并为单页应用配置回退到 `index.html`。

## 线上验证

```bash
APP_URL="https://your-domain.example/invitation/" npm run test:e2e
```

测试覆盖底图上传、项目保存、姓名定位与锁定、模式存档、邀约文案、图片复制、导出记录、Excel 导入、PNG/ZIP 导出和移动端布局。
