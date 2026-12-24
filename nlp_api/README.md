# NLP API

The NLP API facilitates communication and data exchange between the Norm Editor and the Machine Learning (ML) model which has been trained to identify actors, recipients, actions, and objects in normative Dutch texts (more information about it can be found at: https://gitlab.com/normativesystems/flintfillers). 

# NLP API Scope

The NLP API is designed to receive JSON data from the Norm Editor. After processing data through the ML model, it sends the resulting labels back to the editor. These labels aid users in organizing data in line with the FLINT framework's conceptualization, particularly focusing on the entities within the ACT frame.

# How to Run It

To try the API, you have two primary options: running the app.py script directly or building and running a Docker container. Here's how you can proceed with each method:

- **Running app.py Directly**: 

1. Ensure that Python is installed on your system.

2. Navigate to `nlp_api/API_NLP`, the directory containing app.py, using the command line interface (Command Prompt, PowerShell, or Terminal).
Before running app.py, make sure all the necessary dependencies (libraries or modules) are installed. Dependencies are declared in `pyproject.toml`; the `requirements*.txt` files are **generated lockfiles with a hash for every package** (do not edit by hand). They need Python 3.14 and are compiled for Linux, where `torch` brings the CUDA packages with it: `pip install --require-hashes -r requirements.txt` (runtime), with `-r requirements-dev.txt` added for the test dependencies. On Windows and macOS those files do not install; use Docker, or install from `pyproject.toml` with `pip install ".[dev]"`, which takes the newest versions it allows. Regenerate the lockfiles from the repository root with `sh scripts/pip-compile.sh nlp_api/API_NLP` (needs Docker only; `--upgrade` or `-P <package>` to move versions).

3. Get a model. The models are not in the repository, and without one the API answers HTTP 500, `Model does not exist on filesystem.` Each model is a directory with the name it has in `AVAILABLE_MODELS` in app.py; the default is `bertje_2022_e4`. The API looks for it in the directory that the environment variable `MODEL_PATH` names, or in the current directory.

4. Run app.py by typing python app.py or python3 app.py in the command line. The API should start on port 8081: `POST /api/predict` takes JSON such as `{"text": "..."}`, and `/swagger/` shows the documentation. You can interact with it by using postman or other similar tools designed for API testing and interaction

- **Building and Running a Docker Container**:

1. Install Docker on your system if you haven't already. You can download it from the official Docker website.

2. Navigate to `nlp_api/API_NLP`, the directory containing the Dockerfile.

3. Build the Docker container: `docker build -t nlp-api .`

4. Once the container is built, run it, with the models from the directory `models`: `docker run --rm -p 8081:8081 -e MODEL_PATH=/mnt/models -v "$(pwd)/models:/mnt/models" nlp-api` (in PowerShell `"${PWD}/models:/mnt/models"`).
After the container starts, the API should be accessible in the same way as if you ran app.py directly. 








 
