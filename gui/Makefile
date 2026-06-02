run_ssr:
	quasar build -m ssr --debug && \
	source .env && \	
	pm2-runtime dist/ssr/index.js