# NLP API

The NLP API facilitates communication and data exchange between the Norm Editor and the Machine Learning (ML) model which has been trained to identify actors, recipients, actions, and objects in normative Dutch texts (more information about it can be found at: https://gitlab.com/normativesystems/flintfillers). 

# NLP API Scope

The NLP API is designed to receive JSON data from the Norm Editor. After processing data through the ML model, it sends the resulting labels back to the editor. These labels aid users in organizing data in line with the FLINT framework's conceptualization, particularly focusing on the entities within the ACT frame.

# How to Run It

To try the API, you have two primary options: running the app.py script directly or building and running a Docker container. Here's how you can proceed with each method:

- **Running app.py Directly**: 

1. Ensure that Python is installed on your system.

2. Navigate to the directory containing app.py using the command line interface (Command Prompt, PowerShell, or Terminal).
Before running app.py, make sure all the necessary dependencies (libraries or modules) are installed. Dependencies are declared in `API_NLP/pyproject.toml`; the `API_NLP/requirements*.txt` files are **generated, hashed lockfiles** (do not edit by hand). Install with `pip install -r API_NLP/requirements.txt` (runtime) or `-r API_NLP/requirements-dev.txt` (adds the test deps). The lockfile targets Python **3.9–3.11** (`torch==2.0.1` has no wheels past 3.11; the resolved deps such as numpy 2.x need ≥3.9). Note the Dockerfile still uses `python:3.8`, which is EOL and cannot install this lockfile — it should be bumped to 3.9–3.11 (3.11 matches the other services). Regenerate on a 3.9–3.11 interpreter: `pip-compile --generate-hashes --strip-extras -o requirements.txt pyproject.toml` (and `--extra dev -o requirements-dev.txt`).

3. Run app.py by typing python app.py or python3 app.py in the command line.The API should start, and you can interact with it by using postman or other similar tools designed for API testing and interaction

- **Building and Running a Docker Container**:

1. Install Docker on your system if you haven't already. You can download it from the official Docker website.

2. Navigate to the directory containing the Dockerfile.

3. Build the Docker container 

4. Once the container is built, run it. 
After the container starts, the API should be accessible in the same way as if you ran app.py directly. 








 
